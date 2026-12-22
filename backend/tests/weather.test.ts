import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { clearDevOutbox, getDevOutbox } from '../src/lib/delivery.js';
import { clearWeatherCache } from '../src/lib/weather.js';

const app = createApp();

async function signedInFarmer(email: string, phone: string) {
  const agent = request.agent(app);
  const registered = await agent.post('/api/auth/register/farmer').send({
    fullName: 'Weather Test Farmer', email, phone, password: 'Password@123', confirmPassword: 'Password@123',
    farmName: 'Weather Farm', city: 'Pune', district: 'Pune', state: 'Maharashtra', acceptTerms: true, acceptPrivacy: true,
  });
  expect(registered.status).toBe(201);
  const message = getDevOutbox().find((entry) => entry.recipient === email && entry.purpose === 'VERIFICATION');
  expect(message).toBeDefined();
  expect((await agent.post('/api/auth/verify-email').send({ token: message!.token })).status).toBe(200);
  expect((await agent.post('/api/auth/login').send({ email, password: 'Password@123', portal: 'FARMER' })).status).toBe(200);
  return agent;
}

function weatherFixture() {
  const today = new Date().toISOString().slice(0, 10);
  const dateAtOffset = (offset: number) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  const dates = Array.from({ length: 10 }, (_, index) => dateAtOffset(index - 7));
  const todayIndex = 7;
  const precipitation = dates.map((_, index) => index < todayIndex ? 1 : index === todayIndex ? 12 : index === todayIndex + 1 ? 20 : 0);
  const fill = (fallback: number, values: Record<number, number>) => dates.map((_, index) => values[index] ?? fallback);
  return {
    today,
    weather: {
      timezone: 'Asia/Kolkata',
      current: { time: `${today}T12:00`, temperature_2m: 31, relative_humidity_2m: 42, precipitation: 0.2, rain: 0.2, wind_speed_10m: 14, weather_code: 2 },
      daily: {
        time: dates,
        rain_sum: precipitation,
        temperature_2m_max: fill(28, { [todayIndex + 1]: 35 }),
        temperature_2m_min: fill(18, {}),
        relative_humidity_2m_mean: fill(60, { [todayIndex + 1]: 35 }),
        precipitation_probability_max: fill(0, { [todayIndex]: 80, [todayIndex + 1]: 90 }),
        wind_speed_10m_max: fill(12, { [todayIndex + 1]: 30 }),
        et0_fao_evapotranspiration: fill(4, {}),
      },
      hourly: {
        time: [`${today}T13:00`, `${today}T14:00`],
        rain: [1.2, 1.8],
      },
    },
  };
}

function jsonResponse(value: unknown) { return new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } }); }

describe('Farm weather and dated irrigation recommendations', () => {
  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    clearDevOutbox(); clearWeatherCache();
    await prisma.auditLog.deleteMany();
    await prisma.consentRecord.deleteMany();
    await prisma.passwordResetToken.deleteMany();
    await prisma.verificationToken.deleteMany();
    await prisma.session.deleteMany();
    await prisma.irrigationRecommendation.deleteMany();
    await prisma.irrigationPlan.deleteMany();
    await prisma.farm.deleteMany();
    await prisma.farmerProfile.deleteMany();
    await prisma.buyerProfile.deleteMany();
    await prisma.consumerProfile.deleteMany();
    await prisma.user.deleteMany();
  });
  afterEach(() => vi.restoreAllMocks());

  it('fetches provider current/forecast data, updates a daily recommendation, and retains dated history', async () => {
    const farmer = await signedInFarmer('weather-forecast@farm.test', '+919876500131');
    const farm = await farmer.post('/api/farmer/farms').send({ name: 'Pune Weather Farm', city: 'Pune', district: 'Pune', state: 'Maharashtra', acreage: 1 });
    const farmId = farm.body.farm.id as string;
    const zone = await farmer.post(`/api/farmer/farms/${farmId}/zones`).send({ name: 'North Zone', acreage: 0.1 });
    const crop = await farmer.post('/api/farmer/crops').send({ farmId, zoneId: zone.body.zone.id, name: 'Tomato' });
    const plan = await farmer.post('/api/farmer/irrigation/plans').send({
      farmId, zoneId: zone.body.zone.id, cropId: crop.body.crop.id, cropName: 'Tomato', method: 'DRIP',
      areaAcres: 0.1, growthStage: 'VEGETATIVE', soilType: 'SANDY', waterHoldingMmPerM: 100,
      currentMoisturePct: 40, targetMoisturePct: 80, recentRainfallMm: 1, cropEtcMmPerDay: 4.5,
      flowRateLitresPerMin: 20,
    });
    expect(plan.status).toBe(201);
    const fixture = weatherFixture();
    const weatherApi = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.hostname.includes('geocoding-api')) return jsonResponse({ results: [{ name: 'Pune', latitude: 18.52, longitude: 73.85, admin1: 'Maharashtra', country: 'India', timezone: 'Asia/Kolkata' }] });
      return jsonResponse(fixture.weather);
    });

    const response = await farmer.get(`/api/farmer/irrigation/weather/${farmId}`);
    expect(response.status).toBe(200);
    expect(response.body.weather.current).toMatchObject({ temperatureC: 31, humidityPct: 42, rainMm: 0.2, windKmh: 14 });
    expect(response.body.weather.current.source).toBe('OPEN_METEO_CURRENT_MODEL');
    expect(response.body.weather.recentRainfall).toMatchObject({ days: 7, precipitationMm: 7, source: 'OPEN_METEO_HISTORICAL_MODEL_ESTIMATE' });
    expect(response.body.weather.forecast).toHaveLength(3);
    expect(response.body.weather.forecast[0].precipitationMm).toBe(3);
    expect(response.body.recommendationHistory).toHaveLength(3);
    const today = response.body.recommendationHistory.find((entry: { recommendationDate: string }) => entry.recommendationDate === fixture.today);
    const tomorrow = response.body.recommendationHistory.find((entry: { recommendationDate: string }) => entry.recommendationDate !== fixture.today && entry.forecastRainMm === 20);
    expect(today.action).toBe('IRRIGATE');
    expect(tomorrow.action).toBe('WAIT_FOR_RAIN');
    expect(tomorrow.reason).toContain('model-based 7-day rainfall estimate');
    expect(tomorrow.reason).toContain('crop ETc');
    expect(tomorrow.changeSummary).toContain('Compared with the previous date');
    expect(weatherApi).toHaveBeenCalledTimes(2);
    expect(String(weatherApi.mock.calls[1][0])).toContain('api.open-meteo.com');
    expect(JSON.stringify(response.body)).not.toContain('apikey');

    weatherApi.mockRejectedValue(new Error('offline'));
    const stale = await farmer.get(`/api/farmer/irrigation/weather/${farmId}?refresh=true`);
    expect(stale.body.weatherStatus).toBe('STALE');
    expect(stale.body.weather.stale).toBe(true);
    expect(stale.body.recommendationHistory).toHaveLength(3);
    expect(await prisma.irrigationRecommendation.count({ where: { planId: plan.body.plan.id } })).toBe(3);
  });

  it('keeps manual irrigation and saved recommendations available when the provider is unavailable, and enforces farm ownership', async () => {
    const farmer = await signedInFarmer('weather-fallback@farm.test', '+919876500132');
    const other = await signedInFarmer('weather-other@farm.test', '+919876500133');
    const farm = await farmer.post('/api/farmer/farms').send({ name: 'Manual Fallback Farm', city: 'Pune', district: 'Pune', state: 'Maharashtra' });
    const farmId = farm.body.farm.id as string;
    const plan = await farmer.post('/api/farmer/irrigation/plans').send({
      farmId, cropName: 'Chickpea', method: 'DRIP', areaAcres: 0.2, growthStage: 'VEGETATIVE',
      soilType: 'LOAMY', waterHoldingMmPerM: 80, currentMoisturePct: 45, targetMoisturePct: 75,
      temperatureC: 29, humidityPct: 50, recentRainfallMm: 0, flowRateLitresPerMin: 12,
    });
    expect(plan.status).toBe(201);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    const unavailable = await farmer.get(`/api/farmer/irrigation/weather/${farmId}`);
    expect(unavailable.status).toBe(200);
    expect(unavailable.body.weather).toBeNull();
    expect(unavailable.body.weatherStatus).toBe('UNAVAILABLE');
    expect(unavailable.body.weatherError).toContain('temporarily unavailable');
    expect((await farmer.get('/api/farmer/irrigation')).body.plans).toHaveLength(1);
    expect((await other.get(`/api/farmer/irrigation/weather/${farmId}`)).status).toBe(404);
  });
});
