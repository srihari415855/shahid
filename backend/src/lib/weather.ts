import { env } from '../config/env.js';

export class WeatherServiceError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export interface WeatherDay {
  date: string;
  temperatureMaxC: number | null;
  temperatureMinC: number | null;
  humidityPct: number | null;
  precipitationMm: number;
  precipitationProbabilityPct: number | null;
  windMaxKmh: number | null;
  et0Mm: number | null;
}

export interface FarmWeather {
  location: string;
  timezone: string;
  updatedAt: string;
  stale: boolean;
  current: {
    time: string;
    temperatureC: number | null;
    humidityPct: number | null;
    precipitationMm: number | null;
    rainMm: number | null;
    windKmh: number | null;
    weatherCode: number | null;
    source: 'OPEN_METEO_CURRENT_MODEL';
  };
  recentRainfall: { days: number; precipitationMm: number; source: 'OPEN_METEO_HISTORICAL_MODEL_ESTIMATE' };
  forecast: WeatherDay[];
  forecastSource: 'OPEN_METEO_FORECAST_MODEL';
  attribution: string;
}

type FarmLocation = { id: string; city: string | null; district: string | null; state: string | null };
type NumericSeries = Record<string, Array<number | null> | undefined>;
type GeocodingResponse = { results?: Array<{ name?: string; latitude?: number; longitude?: number; admin1?: string; admin2?: string; country?: string; timezone?: string }> };
type OpenMeteoResponse = {
  timezone?: string;
  current?: Record<string, string | number | null>;
  daily?: NumericSeries & { time?: string[] };
  hourly?: NumericSeries & { time?: string[] };
};

type WeatherCache = { locationKey: string; data: FarmWeather; expiresAt: number };
const cache = new Map<string, WeatherCache>();

export async function getFarmWeather(farm: FarmLocation, forceRefresh = false): Promise<FarmWeather> {
  const place = [farm.city, farm.district, farm.state].filter(Boolean).join(', ');
  if (!place) throw new WeatherServiceError('Add a city or district and state to this farm to look up weather.', 422);
  const locationKey = place.toLocaleLowerCase();
  const cached = cache.get(farm.id);
  const ttlMs = Math.max(300, env.weatherCacheTtlSeconds) * 1000;
  if (!forceRefresh && cached?.locationKey === locationKey && cached.expiresAt > Date.now()) return cached.data;

  try {
    const data = await fetchWeather(place, farm.city || farm.district || '', farm.state || '', locationKey);
    cache.set(farm.id, { locationKey, data, expiresAt: Date.now() + ttlMs });
    return data;
  } catch (error) {
    if (cached?.locationKey === locationKey) return { ...cached.data, stale: true };
    throw error instanceof WeatherServiceError ? error : new WeatherServiceError('Weather service is temporarily unavailable.');
  }
}

export function clearWeatherCache() { cache.clear(); }

async function fetchWeather(place: string, preferredPlace: string, state: string, locationKey: string): Promise<FarmWeather> {
  const hasApiKey = Boolean(env.openMeteoApiKey);
  if (env.nodeEnv === 'production' && !hasApiKey) {
    throw new WeatherServiceError('Weather service is not configured for production use.', 503);
  }
  const geoHost = hasApiKey ? 'https://customer-geocoding-api.open-meteo.com' : 'https://geocoding-api.open-meteo.com';
  const weatherHost = hasApiKey ? 'https://customer-api.open-meteo.com' : 'https://api.open-meteo.com';
  const geoUrl = new URL('/v1/search', geoHost);
  geoUrl.searchParams.set('name', [preferredPlace, state].filter(Boolean).join(', ') || place);
  geoUrl.searchParams.set('count', '10');
  geoUrl.searchParams.set('language', 'en');
  if (hasApiKey) geoUrl.searchParams.set('apikey', env.openMeteoApiKey);
  const locations = await requestJson<GeocodingResponse>(geoUrl);
  const results = locations.results || [];
  if (!results.length) throw new WeatherServiceError('Could not match this farm location to a weather forecast.', 422);
  const normalizedState = state.trim().toLocaleLowerCase();
  const normalizedPlace = preferredPlace.trim().toLocaleLowerCase();
  const match = results.find((entry) => entry.name?.trim().toLocaleLowerCase() === normalizedPlace && entry.admin1?.trim().toLocaleLowerCase() === normalizedState)
    || results.find((entry) => entry.admin1?.trim().toLocaleLowerCase() === normalizedState)
    || results[0];
  if (typeof match.latitude !== 'number' || typeof match.longitude !== 'number') {
    throw new WeatherServiceError('The farm location did not return usable coordinates.');
  }

  const weatherUrl = new URL('/v1/forecast', weatherHost);
  weatherUrl.searchParams.set('latitude', String(match.latitude));
  weatherUrl.searchParams.set('longitude', String(match.longitude));
  weatherUrl.searchParams.set('current', 'temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m,weather_code');
  weatherUrl.searchParams.set('hourly', 'temperature_2m,relative_humidity_2m,precipitation_probability,rain,wind_speed_10m');
  weatherUrl.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean,rain_sum,precipitation_probability_max,wind_speed_10m_max,et0_fao_evapotranspiration');
  weatherUrl.searchParams.set('past_days', '7');
  weatherUrl.searchParams.set('forecast_days', '3');
  weatherUrl.searchParams.set('timezone', 'auto');
  if (hasApiKey) weatherUrl.searchParams.set('apikey', env.openMeteoApiKey);
  const response = await requestJson<OpenMeteoResponse>(weatherUrl);
  if (!response.current || !response.daily?.time) throw new WeatherServiceError('Weather provider returned incomplete weather data.');

  const current = response.current;
  const currentTime = typeof current.time === 'string' ? current.time : new Date().toISOString();
  const today = currentTime.slice(0, 10);
  const daily = response.daily;
  const time = daily.time || [];
  const pastRainfall = time.reduce((sum, day, index) => {
    const daysAgo = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000;
    const amount = valueAt(daily.rain_sum, index);
    return daysAgo >= 1 && daysAgo <= 7 && amount !== null ? sum + amount : sum;
  }, 0);
  const forecast = time.map((date, index): WeatherDay => ({
    date,
    temperatureMaxC: valueAt(daily.temperature_2m_max, index),
    temperatureMinC: valueAt(daily.temperature_2m_min, index),
    humidityPct: valueAt(daily.relative_humidity_2m_mean, index),
    precipitationMm: date === today ? remainingTodayRain(response, today, currentTime, valueAt(daily.rain_sum, index)) : valueAt(daily.rain_sum, index) ?? 0,
    precipitationProbabilityPct: valueAt(daily.precipitation_probability_max, index),
    windMaxKmh: valueAt(daily.wind_speed_10m_max, index),
    et0Mm: valueAt(daily.et0_fao_evapotranspiration, index),
  })).filter((day) => day.date >= today).slice(0, 3);

  return {
    location: [match.name, match.admin1, match.country].filter(Boolean).join(', '),
    timezone: response.timezone || match.timezone || 'auto',
    updatedAt: new Date().toISOString(),
    stale: false,
    current: {
      time: currentTime,
      temperatureC: numberValue(current.temperature_2m),
      humidityPct: numberValue(current.relative_humidity_2m),
      precipitationMm: numberValue(current.precipitation),
      rainMm: numberValue(current.rain),
      windKmh: numberValue(current.wind_speed_10m),
      weatherCode: numberValue(current.weather_code),
      source: 'OPEN_METEO_CURRENT_MODEL',
    },
    recentRainfall: { days: 7, precipitationMm: Math.round(pastRainfall * 10) / 10, source: 'OPEN_METEO_HISTORICAL_MODEL_ESTIMATE' },
    forecast,
    forecastSource: 'OPEN_METEO_FORECAST_MODEL',
    attribution: 'Weather data by Open-Meteo; location data by GeoNames.',
  };
}

function remainingTodayRain(response: OpenMeteoResponse, today: string, currentTime: string, fallback: number | null) {
  const hourly = response.hourly;
  if (!hourly?.time || !hourly.rain) return fallback ?? 0;
  const now = Date.parse(currentTime);
  let total = 0;
  let found = false;
  hourly.time.forEach((time, index) => {
    if (time.slice(0, 10) === today && Date.parse(time) >= now) {
      const amount = valueAt(hourly.rain, index);
      if (amount !== null) { total += amount; found = true; }
    }
  });
  return found ? total : fallback ?? 0;
}

function valueAt(values: Array<number | null> | undefined, index: number): number | null {
  const value = values?.[index];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
function numberValue(value: string | number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

async function requestJson<T>(url: URL): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new WeatherServiceError('Weather provider request failed.');
    return await response.json() as T;
  } catch (error) {
    if (error instanceof WeatherServiceError) throw error;
    throw new WeatherServiceError('Weather provider could not be reached.');
  } finally { clearTimeout(timeout); }
}
