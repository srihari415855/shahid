import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { calculateIrrigation, growthStages, irrigationMethods, recommendMethod, soilTypes } from '../lib/irrigation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getFarmWeather, WeatherServiceError } from '../lib/weather.js';
import { refreshDailyRecommendations } from '../lib/weather-recommendations.js';

export const irrigationRouter = Router();
const farmerOnly = [requireAuth, requireRole('FARMER')];

const planInput = z.object({
  farmId: z.string().uuid(),
  zoneId: z.string().uuid().nullable().optional(),
  cropId: z.string().uuid().nullable().optional(),
  cropName: z.string().trim().min(2).max(100),
  method: z.enum(irrigationMethods),
  customMethod: z.string().trim().min(2).max(100).optional().nullable(),
  plantCount: z.number().int().positive().max(10_000_000).optional().nullable(),
  areaAcres: z.number().positive().max(10_000),
  growthStage: z.enum(growthStages),
  soilType: z.enum(soilTypes),
  waterHoldingMmPerM: z.number().positive().max(1000),
  currentMoisturePct: z.number().min(0).max(100),
  targetMoisturePct: z.number().min(0).max(100),
  temperatureC: z.number().min(-20).max(60).optional().nullable(),
  humidityPct: z.number().min(0).max(100).optional().nullable(),
  recentRainfallMm: z.number().min(0).max(1000).optional().nullable(),
  cropEtcMmPerDay: z.number().min(0).max(30).optional().nullable(),
  flowRateLitresPerMin: z.number().positive().max(100_000),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
}).superRefine((data, ctx) => {
  if (data.method === 'CUSTOM' && !data.customMethod?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['customMethod'], message: 'Enter the name of your custom irrigation method.' });
  }
  if (data.targetMoisturePct < data.currentMoisturePct) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['targetMoisturePct'], message: 'Target moisture must be at least the current moisture.' });
  }
});
const timerInput = z.object({ durationMinutes: z.number().int().min(1).max(1440).optional() });

async function completeExpiredPlans(userId: string) {
  const now = new Date();
  await prisma.irrigationPlan.updateMany({
    where: { userId, status: 'RUNNING', endsAt: { lte: now } },
    data: { status: 'COMPLETED', completedAt: now },
  });
}

irrigationRouter.get('/farmer/irrigation/weather/:farmId', ...farmerOnly, async (req, res, next) => {
  try {
    const farm = await prisma.farm.findFirst({ where: { id: req.params.farmId as string, userId: req.user!.id } });
    if (!farm) { res.status(404).json({ error: 'Farm not found.' }); return; }
    try {
      const weather = await getFarmWeather(farm, req.query.refresh === 'true');
      const recommendations = await refreshDailyRecommendations(req.user!.id, farm.id, weather);
      const recommendationHistory = await prisma.irrigationRecommendation.findMany({
        where: { userId: req.user!.id, farmId: farm.id },
        orderBy: [{ recommendationDate: 'desc' }, { createdAt: 'desc' }],
        take: 60,
      });
      res.json({ weather, recommendations, recommendationHistory, weatherStatus: weather.stale ? 'STALE' : 'CURRENT' });
    } catch (err) {
      if (!(err instanceof WeatherServiceError)) throw err;
      const recommendationHistory = await prisma.irrigationRecommendation.findMany({
        where: { userId: req.user!.id, farmId: farm.id },
        orderBy: [{ recommendationDate: 'desc' }, { createdAt: 'desc' }],
        take: 60,
      });
      res.json({
        weather: null,
        recommendations: [],
        recommendationHistory,
        weatherStatus: 'UNAVAILABLE',
        weatherError: err.status === 422 ? err.message : 'Live weather is temporarily unavailable. Use your manual irrigation inputs or try again later.',
      });
    }
  } catch (err) { next(err); }
});

irrigationRouter.get('/farmer/irrigation', ...farmerOnly, async (req, res, next) => {
  try {
    await completeExpiredPlans(req.user!.id);
    const existingFarm = await prisma.farm.findFirst({ where: { userId: req.user!.id } });
    if (!existingFarm) {
      const profile = await prisma.farmerProfile.findUnique({ where: { userId: req.user!.id } });
      if (profile && (profile.farmName || profile.city || profile.district || profile.state)) {
        await prisma.farm.create({ data: {
          userId: req.user!.id,
          name: profile.farmName || 'My Farm',
          city: profile.city,
          district: profile.district,
          state: profile.state,
        } });
      }
    }
    const [farms, plans] = await Promise.all([
      prisma.farm.findMany({
        where: { userId: req.user!.id },
        include: { zones: { orderBy: { createdAt: 'asc' } }, crops: { orderBy: { name: 'asc' } } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.irrigationPlan.findMany({
        where: { userId: req.user!.id },
        include: { farm: { select: { name: true } }, zone: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    res.json({ farms, plans });
  } catch (err) { next(err); }
});

irrigationRouter.post('/farmer/irrigation/plans', ...farmerOnly, async (req, res, next) => {
  try {
    const data = planInput.parse(req.body);
    const farm = await prisma.farm.findFirst({ where: { id: data.farmId, userId: req.user!.id } });
    if (!farm) { res.status(404).json({ error: 'Farm not found.' }); return; }
    if (data.zoneId) {
      const zone = await prisma.zone.findFirst({ where: { id: data.zoneId, farmId: farm.id } });
      if (!zone) { res.status(400).json({ error: 'Choose a zone belonging to this farm.' }); return; }
    }
    if (data.cropId) {
      const crop = await prisma.crop.findFirst({ where: { id: data.cropId, farmId: farm.id } });
      if (!crop) { res.status(400).json({ error: 'Choose a crop belonging to this farm.' }); return; }
      if (data.zoneId && crop.zoneId && crop.zoneId !== data.zoneId) {
        res.status(400).json({ error: 'The selected crop is assigned to a different zone.' }); return;
      }
    }
    if (data.method === 'CUSTOM' && !data.customMethod?.trim()) {
      res.status(400).json({ error: 'Enter the name of your custom irrigation method.' }); return;
    }

    const result = calculateIrrigation(data);
    const recommendedMethod = recommendMethod(data.soilType, data.cropName);
    const durationMinutes = result.waterRequirementLitres === 0
      ? 0
      : data.durationMinutes ?? Math.max(1, Math.min(1440, Math.ceil(result.estimatedMinutes)));
    const plan = await prisma.irrigationPlan.create({
      data: {
        userId: req.user!.id,
        farmId: farm.id,
        zoneId: data.zoneId || null,
        cropId: data.cropId || null,
        cropName: data.cropName,
        method: data.method,
        customMethod: data.method === 'CUSTOM' ? data.customMethod!.trim() : null,
        plantCount: data.plantCount ?? null,
        areaAcres: data.areaAcres,
        growthStage: data.growthStage,
        soilType: data.soilType,
        waterHoldingMmPerM: data.waterHoldingMmPerM,
        currentMoisturePct: data.currentMoisturePct,
        targetMoisturePct: data.targetMoisturePct,
        temperatureC: data.temperatureC ?? null,
        humidityPct: data.humidityPct ?? null,
        recentRainfallMm: data.recentRainfallMm ?? null,
        cropEtcMmPerDay: data.cropEtcMmPerDay ?? null,
        flowRateLitresPerMin: data.flowRateLitresPerMin,
        recommendedMethod,
        waterDeficitMm: result.waterDeficitMm,
        waterRequirementLitres: result.waterRequirementLitres,
        estimatedMinutes: result.estimatedMinutes,
        durationSeconds: durationMinutes * 60,
      },
      include: { farm: { select: { name: true } }, zone: { select: { name: true } } },
    });
    res.status(201).json({ plan, calculation: result, estimateBasis: 'MANUAL_INPUTS' });
  } catch (err) { next(err); }
});

irrigationRouter.post('/farmer/irrigation/plans/:planId/start', ...farmerOnly, async (req, res, next) => {
  try {
    const { durationMinutes } = timerInput.parse(req.body || {});
    const owned = await prisma.irrigationPlan.findFirst({ where: { id: req.params.planId as string, userId: req.user!.id } });
    if (!owned) { res.status(404).json({ error: 'Irrigation plan not found.' }); return; }
    if (owned.status === 'RUNNING') { res.status(409).json({ error: 'This irrigation timer is already running.' }); return; }
    const active = await prisma.irrigationPlan.findFirst({ where: { userId: req.user!.id, status: { in: ['RUNNING', 'PAUSED'] } } });
    if (active) { res.status(409).json({ error: 'Stop the active irrigation timer before starting another.' }); return; }
    const durationSeconds = durationMinutes ? durationMinutes * 60 : owned.durationSeconds;
    if (owned.status !== 'CALCULATED' || durationSeconds < 1) {
      res.status(400).json({ error: 'A plan with a positive configured duration is required before starting the timer.' }); return;
    }
    const startedAt = new Date();
    const plan = await prisma.irrigationPlan.update({
      where: { id: owned.id },
      data: { status: 'RUNNING', durationSeconds, startedAt, endsAt: new Date(startedAt.getTime() + durationSeconds * 1000) },
      include: { farm: { select: { name: true } }, zone: { select: { name: true } } },
    });
    res.json({ plan });
  } catch (err) { next(err); }
});

irrigationRouter.post('/farmer/irrigation/plans/:planId/pause', ...farmerOnly, async (req, res, next) => {
  try {
    const owned = await prisma.irrigationPlan.findFirst({ where: { id: req.params.planId as string, userId: req.user!.id } });
    if (!owned) { res.status(404).json({ error: 'Irrigation plan not found.' }); return; }
    if (owned.status !== 'RUNNING' || !owned.endsAt) { res.status(409).json({ error: 'There is no running timer to pause.' }); return; }
    const remaining = Math.max(0, Math.ceil((owned.endsAt.getTime() - Date.now()) / 1000));
    if (!remaining) {
      const now = new Date();
      const plan = await prisma.irrigationPlan.update({ where: { id: owned.id }, data: { status: 'COMPLETED', completedAt: now }, include: { farm: { select: { name: true } }, zone: { select: { name: true } } } });
      res.json({ plan }); return;
    }
    const plan = await prisma.irrigationPlan.update({ where: { id: owned.id }, data: { status: 'PAUSED', durationSeconds: remaining, endsAt: null }, include: { farm: { select: { name: true } }, zone: { select: { name: true } } } });
    res.json({ plan });
  } catch (err) { next(err); }
});

irrigationRouter.post('/farmer/irrigation/plans/:planId/resume', ...farmerOnly, async (req, res, next) => {
  try {
    const owned = await prisma.irrigationPlan.findFirst({ where: { id: req.params.planId as string, userId: req.user!.id } });
    if (!owned) { res.status(404).json({ error: 'Irrigation plan not found.' }); return; }
    if (owned.status !== 'PAUSED' || owned.durationSeconds < 1) { res.status(409).json({ error: 'There is no paused timer to resume.' }); return; }
    const active = await prisma.irrigationPlan.findFirst({ where: { userId: req.user!.id, status: 'RUNNING' } });
    if (active) { res.status(409).json({ error: 'Stop the active irrigation timer before resuming another.' }); return; }
    const startedAt = new Date();
    const plan = await prisma.irrigationPlan.update({ where: { id: owned.id }, data: { status: 'RUNNING', startedAt, endsAt: new Date(startedAt.getTime() + owned.durationSeconds * 1000) }, include: { farm: { select: { name: true } }, zone: { select: { name: true } } } });
    res.json({ plan });
  } catch (err) { next(err); }
});

irrigationRouter.post('/farmer/irrigation/plans/:planId/add-time', ...farmerOnly, async (req, res, next) => {
  try {
    const { minutes } = z.object({ minutes: z.number().int().min(1).max(1440) }).parse(req.body || {});
    const owned = await prisma.irrigationPlan.findFirst({ where: { id: req.params.planId as string, userId: req.user!.id } });
    if (!owned) { res.status(404).json({ error: 'Irrigation plan not found.' }); return; }
    if (owned.status !== 'RUNNING' && owned.status !== 'PAUSED') { res.status(409).json({ error: 'Time can only be added to an active or paused timer.' }); return; }
    const addedSeconds = minutes * 60;
    const remaining = owned.status === 'PAUSED' ? owned.durationSeconds : Math.max(0, Math.ceil(((owned.endsAt?.getTime() || 0) - Date.now()) / 1000));
    const durationSeconds = remaining + addedSeconds;
    const plan = await prisma.irrigationPlan.update({ where: { id: owned.id }, data: { durationSeconds, endsAt: owned.status === 'RUNNING' ? new Date(Date.now() + durationSeconds * 1000) : null }, include: { farm: { select: { name: true } }, zone: { select: { name: true } } } });
    res.json({ plan });
  } catch (err) { next(err); }
});

irrigationRouter.post('/farmer/irrigation/plans/:planId/stop', ...farmerOnly, async (req, res, next) => {
  try {
    const owned = await prisma.irrigationPlan.findFirst({ where: { id: req.params.planId as string, userId: req.user!.id } });
    if (!owned) { res.status(404).json({ error: 'Irrigation plan not found.' }); return; }
    if (owned.status !== 'RUNNING' && owned.status !== 'PAUSED') { res.status(409).json({ error: 'There is no active timer to stop.' }); return; }
    const now = new Date();
    const completed = owned.status === 'RUNNING' && owned.endsAt !== null && owned.endsAt <= now;
    const plan = await prisma.irrigationPlan.update({
      where: { id: owned.id },
      data: completed ? { status: 'COMPLETED', completedAt: now } : { status: 'STOPPED', stoppedAt: now },
      include: { farm: { select: { name: true } }, zone: { select: { name: true } } },
    });
    res.json({ plan, message: completed ? 'Irrigation timer completed.' : 'Irrigation timer stopped.' });
  } catch (err) { next(err); }
});
