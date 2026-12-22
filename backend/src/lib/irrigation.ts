export const irrigationMethods = [
  'DRIP', 'SPRINKLER', 'SUBSURFACE_DRIP', 'MICRO_SPRINKLER', 'FURROW',
  'FLOOD_BASIN', 'RAIN_GUN_CENTER_PIVOT', 'MANUAL_HOSE', 'CUSTOM',
] as const;

export const growthStages = ['SEEDLING', 'VEGETATIVE', 'FLOWERING', 'FRUITING', 'MATURITY'] as const;
export const soilTypes = ['SANDY', 'LOAMY', 'CLAY', 'SILTY', 'PEAT', 'CHALK', 'OTHER'] as const;

const rootDepthMetres: Record<(typeof growthStages)[number], number> = {
  SEEDLING: 0.15,
  VEGETATIVE: 0.30,
  FLOWERING: 0.45,
  FRUITING: 0.45,
  MATURITY: 0.30,
};

const applicationEfficiency: Record<(typeof irrigationMethods)[number], number> = {
  DRIP: 0.90,
  SPRINKLER: 0.75,
  SUBSURFACE_DRIP: 0.92,
  MICRO_SPRINKLER: 0.80,
  FURROW: 0.60,
  FLOOD_BASIN: 0.50,
  RAIN_GUN_CENTER_PIVOT: 0.75,
  MANUAL_HOSE: 0.65,
  CUSTOM: 0.70,
};

export function recommendMethod(soilType: (typeof soilTypes)[number], cropName: string) {
  if (!cropName.trim() || soilType === 'OTHER') return null;
  if (soilType === 'SANDY' || soilType === 'LOAMY' || soilType === 'PEAT' || soilType === 'CHALK') return 'DRIP';
  return 'SPRINKLER';
}

export function calculateIrrigation(input: {
  areaAcres: number;
  growthStage: (typeof growthStages)[number];
  soilType: (typeof soilTypes)[number];
  waterHoldingMmPerM: number;
  currentMoisturePct: number;
  targetMoisturePct: number;
  recentRainfallMm?: number | null;
  method: (typeof irrigationMethods)[number];
  flowRateLitresPerMin: number;
}) {
  const rootZoneDepthMetres = rootDepthMetres[input.growthStage];
  const moistureGap = Math.max(0, input.targetMoisturePct - input.currentMoisturePct) / 100;
  const soilDeficitMm = input.waterHoldingMmPerM * rootZoneDepthMetres * moistureGap;
  // Planning assumption: 80% of farmer-reported recent rainfall is effective in the root zone.
  const effectiveRainfallMm = (input.recentRainfallMm ?? 0) * 0.8;
  const waterDeficitMm = Math.max(0, soilDeficitMm - effectiveRainfallMm);
  const areaSquareMetres = input.areaAcres * 4046.8564224;
  const efficiency = applicationEfficiency[input.method];
  const waterRequirementLitres = Math.ceil((waterDeficitMm * areaSquareMetres) / efficiency);
  const estimatedMinutes = waterRequirementLitres / input.flowRateLitresPerMin;
  return { rootZoneDepthMetres, soilDeficitMm, effectiveRainfallMm, waterDeficitMm, areaSquareMetres, applicationEfficiency: efficiency, waterRequirementLitres, estimatedMinutes };
}
