import { IrrigationPlan } from '@prisma/client';
import { prisma } from './prisma.js';
import { calculateIrrigation } from './irrigation.js';
import { FarmWeather, WeatherDay } from './weather.js';

const rootDepthByStage: Record<string, number> = {
  SEEDLING: 0.15, VEGETATIVE: 0.30, FLOWERING: 0.45, FRUITING: 0.45, MATURITY: 0.30,
};

export async function refreshDailyRecommendations(userId: string, farmId: string, weather: FarmWeather) {
  const plans = await prisma.irrigationPlan.findMany({
    where: { userId, farmId }, orderBy: { createdAt: 'desc' }, take: 100,
  });
  const latestByCrop = new Map<string, IrrigationPlan>();
  for (const plan of plans) {
    const key = `${plan.zoneId || 'farm'}:${plan.cropId || plan.cropName.trim().toLocaleLowerCase()}`;
    if (!latestByCrop.has(key)) latestByCrop.set(key, plan);
  }

  const refreshed: Array<{ planId: string; date: string; action: string; waterRequirementLitres: number }> = [];
  for (const plan of [...latestByCrop.values()].slice(0, 20)) {
    const calculation = calculateIrrigation({
      areaAcres: plan.areaAcres,
      growthStage: plan.growthStage as 'SEEDLING' | 'VEGETATIVE' | 'FLOWERING' | 'FRUITING' | 'MATURITY',
      soilType: plan.soilType as 'SANDY' | 'LOAMY' | 'CLAY' | 'SILTY' | 'PEAT' | 'CHALK' | 'OTHER',
      waterHoldingMmPerM: plan.waterHoldingMmPerM,
      currentMoisturePct: plan.currentMoisturePct,
      targetMoisturePct: plan.targetMoisturePct,
      method: plan.method as 'DRIP' | 'SPRINKLER' | 'SUBSURFACE_DRIP' | 'MICRO_SPRINKLER' | 'FURROW' | 'FLOOD_BASIN' | 'RAIN_GUN_CENTER_PIVOT' | 'MANUAL_HOSE' | 'CUSTOM',
      flowRateLitresPerMin: plan.flowRateLitresPerMin,
    });
    const recent = await prisma.irrigationRecommendation.findFirst({
      where: { planId: plan.id, recommendationDate: { lt: weather.forecast[0]?.date || '9999-99-99' } },
      orderBy: { recommendationDate: 'desc' },
    });
    let prior: { date: string; rain: number; temp: number | null; humidity: number | null; wind: number | null; water: number; action: string } | null = recent ? {
      date: recent.recommendationDate, rain: recent.forecastRainMm ?? 0,
      temp: recent.forecastTemperatureMaxC, humidity: recent.forecastHumidityPct,
      wind: recent.forecastWindKmh, water: recent.waterRequirementLitres, action: recent.action,
    } : null;

    for (let index = 0; index < weather.forecast.length; index += 1) {
      const forecast = weather.forecast[index];
      const calculationForDay = buildRecommendation(plan, calculation, weather, forecast, index);
      const changeSummary = explainChange(prior, forecast, calculationForDay.waterRequirementLitres, calculationForDay.action, weather.forecast[index - 1]?.date);
      const record = await prisma.irrigationRecommendation.upsert({
        where: { planId_recommendationDate: { planId: plan.id, recommendationDate: forecast.date } },
        create: recommendationData(userId, farmId, plan, weather, forecast, calculationForDay, changeSummary),
        update: recommendationData(userId, farmId, plan, weather, forecast, calculationForDay, changeSummary),
      });
      refreshed.push({ planId: plan.id, date: record.recommendationDate, action: record.action, waterRequirementLitres: record.waterRequirementLitres });
      prior = { date: forecast.date, rain: forecast.precipitationMm, temp: forecast.temperatureMaxC, humidity: forecast.humidityPct, wind: forecast.windMaxKmh, water: calculationForDay.waterRequirementLitres, action: calculationForDay.action };
    }
  }
  return refreshed;
}

function buildRecommendation(
  plan: IrrigationPlan,
  calculation: ReturnType<typeof calculateIrrigation>,
  weather: FarmWeather,
  day: WeatherDay,
  dayOffset: number,
) {
  // Use the larger of the overlapping manual and provider 7-day rainfall estimates, not their sum.
  const recentRainfallMm = Math.max(plan.recentRainfallMm ?? 0, weather.recentRainfall.precipitationMm);
  const effectiveRecentRainMm = recentRainfallMm * 0.8;
  const cropDemandMm = (plan.cropEtcMmPerDay ?? 0) * dayOffset;
  const deficitBeforeForecastMm = Math.max(0, calculation.soilDeficitMm - effectiveRecentRainMm + cropDemandMm);
  const probability = day.precipitationProbabilityPct ?? 100;
  const effectiveForecastRainMm = day.precipitationMm * 0.8 * probability / 100;
  const waterDeficitMm = Math.max(0, deficitBeforeForecastMm - effectiveForecastRainMm);
  const areaSquareMetres = plan.areaAcres * 4046.8564224;
  const waterRequirementLitres = Math.ceil(waterDeficitMm * areaSquareMetres / calculation.applicationEfficiency);
  const action = deficitBeforeForecastMm <= 1
    ? 'MONITOR'
    : effectiveForecastRainMm >= deficitBeforeForecastMm
      ? 'WAIT_FOR_RAIN'
      : 'IRRIGATE';

  const reasons = [
    `Saved ${plan.cropName} plan from ${plan.createdAt.toISOString().slice(0, 10)}: soil moisture ${plan.currentMoisturePct}% (target ${plan.targetMoisturePct}%), ${plan.soilType.toLocaleLowerCase()} soil and ${plan.growthStage.toLocaleLowerCase()} stage (${rootDepthByStage[plan.growthStage] ?? 0} m assumed root depth).`,
    `The model-based 7-day rainfall estimate is ${weather.recentRainfall.precipitationMm.toFixed(1)} mm; farmer-entered recent rainfall is ${(plan.recentRainfallMm ?? 0).toFixed(1)} mm. The larger value is used (80% effective) to avoid double-counting overlapping rainfall inputs.`,
    `For ${day.date}, forecast rainfall is ${day.precipitationMm.toFixed(1)} mm with ${probability}% precipitation probability; probability-adjusted effective rainfall is ${effectiveForecastRainMm.toFixed(1)} mm.`,
    plan.cropEtcMmPerDay !== null
      ? `Saved crop ETc of ${plan.cropEtcMmPerDay.toFixed(1)} mm/day is projected for ${dayOffset} day(s) after the current forecast day.`
      : 'No crop ETc was saved, so no additional crop-demand projection is added.',
  ];
  if (day.temperatureMaxC !== null && day.temperatureMaxC >= 32) reasons.push(`The ${day.temperatureMaxC.toFixed(1)}°C forecast high is hot; recheck soil moisture before scheduling.`);
  if (day.humidityPct !== null && day.humidityPct < 40) reasons.push(`Forecast mean humidity is ${day.humidityPct.toFixed(0)}%, indicating dry air; monitor the crop and soil.`);
  if (day.windMaxKmh !== null && day.windMaxKmh >= 25) reasons.push(`Forecast wind reaches ${day.windMaxKmh.toFixed(1)} km/h; if irrigating, choose a calmer time to limit drift and evaporation.`);
  reasons.push(`Projected deficit is ${waterDeficitMm.toFixed(1)} mm (${waterRequirementLitres.toLocaleString()} L using the saved area and method efficiency). This projection assumes no irrigation occurs between the saved moisture input and this date.`);
  return { action, waterDeficitMm, waterRequirementLitres, reasons: reasons.join(' ') };
}

function explainChange(
  prior: { date: string; rain: number; temp: number | null; humidity: number | null; wind: number | null; water: number; action: string } | null,
  forecast: WeatherDay,
  waterRequirementLitres: number,
  action: string,
  sameRequestPriorDate?: string,
) {
  if (!prior) return 'Baseline recommendation from the current forecast and the latest saved soil, crop, and irrigation-plan inputs.';
  const rainDelta = forecast.precipitationMm - prior.rain;
  const waterDelta = waterRequirementLitres - prior.water;
  const changes = [`compared with ${sameRequestPriorDate || prior.date}, forecast rain is ${rainDelta >= 0 ? `${rainDelta.toFixed(1)} mm higher` : `${Math.abs(rainDelta).toFixed(1)} mm lower`}`];
  if (prior.temp !== null && forecast.temperatureMaxC !== null && Math.abs(forecast.temperatureMaxC - prior.temp) >= 0.5) {
    const delta = forecast.temperatureMaxC - prior.temp;
    changes.push(`the forecast high is ${Math.abs(delta).toFixed(1)}°C ${delta >= 0 ? 'higher' : 'lower'}`);
  }
  if (prior.humidity !== null && forecast.humidityPct !== null && Math.abs(forecast.humidityPct - prior.humidity) >= 5) {
    const delta = forecast.humidityPct - prior.humidity;
    changes.push(`mean humidity is ${Math.abs(delta).toFixed(0)} percentage points ${delta >= 0 ? 'higher' : 'lower'}`);
  }
  if (prior.wind !== null && forecast.windMaxKmh !== null && Math.abs(forecast.windMaxKmh - prior.wind) >= 2) {
    const delta = forecast.windMaxKmh - prior.wind;
    changes.push(`maximum wind is ${Math.abs(delta).toFixed(1)} km/h ${delta >= 0 ? 'higher' : 'lower'}`);
  }
  changes.push(`and projected irrigation is ${Math.abs(waterDelta).toLocaleString()} L ${waterDelta >= 0 ? 'higher' : 'lower'}`);
  changes.push(prior.action === action ? `the action remains ${action.toLocaleLowerCase().replace(/_/g, ' ')}` : `the action changes from ${prior.action.toLocaleLowerCase().replace(/_/g, ' ')} to ${action.toLocaleLowerCase().replace(/_/g, ' ')}`);
  return `Compared with the previous date, ${changes.join('; ')}.`;
}

function recommendationData(
  userId: string,
  farmId: string,
  plan: IrrigationPlan,
  weather: FarmWeather,
  day: WeatherDay,
  result: ReturnType<typeof buildRecommendation>,
  changeSummary: string,
) {
  return {
    userId, farmId, planId: plan.id, cropName: plan.cropName, growthStage: plan.growthStage,
    soilType: plan.soilType, currentMoisturePct: plan.currentMoisturePct,
    targetMoisturePct: plan.targetMoisturePct, areaAcres: plan.areaAcres, method: plan.method,
    recommendationDate: day.date, action: result.action, waterDeficitMm: result.waterDeficitMm,
    waterRequirementLitres: result.waterRequirementLitres, reason: result.reasons, changeSummary,
    currentTemperatureC: weather.current.temperatureC, currentHumidityPct: weather.current.humidityPct,
    currentRainMm: weather.current.rainMm, currentWindKmh: weather.current.windKmh,
    recentRainfallManualMm: plan.recentRainfallMm,
    recentRainfallWeatherMm: weather.recentRainfall.precipitationMm,
    forecastTemperatureMaxC: day.temperatureMaxC, forecastTemperatureMinC: day.temperatureMinC,
    forecastHumidityPct: day.humidityPct, forecastRainMm: day.precipitationMm,
    forecastRainProbabilityPct: day.precipitationProbabilityPct, forecastWindKmh: day.windMaxKmh,
    forecastEt0Mm: day.et0Mm, weatherUpdatedAt: new Date(weather.updatedAt),
  };
}
