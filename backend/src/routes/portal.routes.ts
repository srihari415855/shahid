import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';

export const portalRouter = Router();

const farmInput = z.object({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().max(80).optional().nullable(),
  district: z.string().trim().max(80).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  acreage: z.number().positive().max(1_000_000).optional().nullable(),
});
const farmUpdateInput = farmInput.partial().extend({ traceabilityPublic: z.boolean().optional() });
const zoneInput = z.object({ name: z.string().trim().min(2).max(100), acreage: z.number().positive().max(1_000_000).optional().nullable() });
const cropFields = z.object({
  farmId: z.string().uuid(),
  zoneId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2).max(100),
  variety: z.string().trim().max(100).optional().nullable(),
  plantedAt: z.string().datetime().optional().nullable(),
  expectedHarvest: z.string().datetime().optional().nullable(),
  status: z.enum(['PLANNED', 'GROWING', 'HARVESTED']).default('PLANNED'),
});
const cropInput = cropFields.refine((data) => !data.plantedAt || !data.expectedHarvest || data.expectedHarvest >= data.plantedAt, {
  message: 'Expected harvest must be on or after planting date.', path: ['expectedHarvest'],
});
const batchFields = z.object({
  cropId: z.string().uuid().optional().nullable(),
  cropName: z.string().trim().min(2).max(100),
  plantedAt: z.string().datetime().optional().nullable(),
  expectedHarvest: z.string().datetime().optional().nullable(),
  actualHarvest: z.string().datetime().optional().nullable(),
  quantity: z.number().positive().max(1_000_000_000).optional().nullable(),
  quantityUnit: z.string().trim().max(24).optional().nullable(),
  status: z.enum(['PLANNED', 'GROWING', 'HARVESTED', 'ARCHIVED']).default('PLANNED'),
  notes: z.string().trim().max(1000).optional().nullable(),
  publiclyApproved: z.boolean().default(false),
});
const batchInput = batchFields.refine((data) => !data.plantedAt || !data.expectedHarvest || data.expectedHarvest >= data.plantedAt, {
  message: 'Expected harvest must be on or after planting date.', path: ['expectedHarvest'],
}).refine((data) => !data.actualHarvest || !data.plantedAt || data.actualHarvest >= data.plantedAt, {
  message: 'Actual harvest must be on or after planting date.', path: ['actualHarvest'],
});
const buyerSearchInput = z.object({ crop: z.string().trim().max(100).optional(), location: z.string().trim().max(120).optional() });
const transactionFields = z.object({
  buyerId: z.string().uuid(), farmId: z.string().uuid(), cropId: z.string().uuid().optional().nullable(),
  cropBatchId: z.string().uuid().optional().nullable(), quantity: z.number().positive().max(1_000_000_000),
  quantityUnit: z.string().trim().max(24).optional().nullable(), agreedPrice: z.number().positive().max(1_000_000_000_000).optional().nullable(),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/).optional().nullable(),
  transactionDate: z.string().datetime().optional(), status: z.enum(['PENDING', 'COMPLETED', 'CANCELLED']).default('PENDING'),
  notes: z.string().trim().max(1000).optional().nullable(),
});

function newFarmId() { return `AGV-${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`; }
function newBatchId() { return `AGVB-${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`; }

async function ensureFarmIds(farms: { id: string; publicFarmId: string | null }[]) {
  for (const farm of farms) {
    if (!farm.publicFarmId) await prisma.farm.update({ where: { id: farm.id }, data: { publicFarmId: newFarmId() } });
  }
}

async function ensureLegacyFarm(userId: string) {
  const existing = await prisma.farm.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
  if (existing) return existing;
  const profile = await prisma.farmerProfile.findUnique({ where: { userId } });
  if (!profile || (!profile.farmName && !profile.city && !profile.district && !profile.state)) return null;
  return prisma.farm.create({
    data: {
      userId,
      name: profile.farmName || 'My Farm',
      city: profile.city,
      district: profile.district,
      state: profile.state,
    },
  });
}

portalRouter.get('/public/overview', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.json({
      platform: 'AGROVERSE',
      accessMode: 'GUEST',
      publicFeatures: [
        'Explore AGROVERSE platform overview',
        'View farmer-approved public farm and crop batch information',
        'Open public farm traceability pages from permanent QR codes',
      ],
    });
  } catch (err) {
    next(err);
  }
});

portalRouter.get(
  '/farmer/dashboard',
  requireAuth,
  requireRole('FARMER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await prisma.farmerProfile.findUnique({
        where: { userId: req.user!.id },
      });
      const farms = await listFarmerFarms(req.user!.id);
      res.json({
        portal: 'FARMER',
        user: req.user,
        profile,
        farms,
        modules: {
          farmsAndCrops: 'Phase 3',
          smartIrrigationAndIoT: 'Phase 4',
          farmIdentityAndQR: 'Available',
          smartBuyerDiscovery: 'Available',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

async function listFarmerFarms(userId: string) {
  await ensureLegacyFarm(userId);
  const rows = await prisma.farm.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
  await ensureFarmIds(rows);
  return prisma.farm.findMany({
    where: { userId },
    include: {
      zones: { orderBy: { createdAt: 'asc' } },
      crops: { orderBy: { createdAt: 'desc' } },
      irrigationPlans: {
        where: { zoneId: { not: null } }, orderBy: { createdAt: 'desc' },
        select: { id: true, zoneId: true, cropId: true, cropName: true, method: true, customMethod: true, growthStage: true, currentMoisturePct: true, temperatureC: true, humidityPct: true, createdAt: true },
      },
      irrigationRecommendations: {
        where: { planId: { not: null } },
        orderBy: { weatherUpdatedAt: 'desc' }, take: 50,
        select: { planId: true, currentTemperatureC: true, currentHumidityPct: true, weatherUpdatedAt: true, plan: { select: { zoneId: true } } },
      },
    },
    orderBy: { createdAt: 'asc' },
  });
}

portalRouter.get('/farmer/farms', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try { res.json({ farms: await listFarmerFarms(req.user!.id) }); } catch (err) { next(err); }
});

portalRouter.post('/farmer/farms', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = farmInput.parse(req.body);
    const farm = await prisma.farm.create({ data: { ...data, userId: req.user!.id, publicFarmId: newFarmId() } });
    res.status(201).json({ farm });
  } catch (err) { next(err); }
});

portalRouter.patch('/farmer/farms/:farmId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = farmUpdateInput.parse(req.body);
    const owned = await prisma.farm.findFirst({ where: { id: (req.params.farmId as string), userId: req.user!.id } });
    if (!owned) { res.status(404).json({ error: 'Farm not found.' }); return; }
    res.json({ farm: await prisma.farm.update({ where: { id: owned.id }, data }) });
  } catch (err) { next(err); }
});

portalRouter.get('/farmer/farms/:farmId/batches', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const farm = await prisma.farm.findFirst({ where: { id: req.params.farmId as string, userId: req.user!.id } });
    if (!farm) { res.status(404).json({ error: 'Farm not found.' }); return; }
    res.json({ batches: await prisma.cropBatch.findMany({ where: { farmId: farm.id }, orderBy: [{ plantedAt: 'desc' }, { createdAt: 'desc' }] }) });
  } catch (err) { next(err); }
});

portalRouter.post('/farmer/farms/:farmId/batches', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = batchInput.parse(req.body);
    const farm = await prisma.farm.findFirst({ where: { id: req.params.farmId as string, userId: req.user!.id } });
    if (!farm) { res.status(404).json({ error: 'Farm not found.' }); return; }
    if (data.cropId && !await prisma.crop.findFirst({ where: { id: data.cropId, farmId: farm.id } })) {
      res.status(400).json({ error: 'Choose a crop belonging to this farm.' }); return;
    }
    const batch = await prisma.cropBatch.create({ data: {
      ...data, batchId: newBatchId(), farmId: farm.id,
      plantedAt: data.plantedAt ? new Date(data.plantedAt) : null,
      expectedHarvest: data.expectedHarvest ? new Date(data.expectedHarvest) : null,
      actualHarvest: data.actualHarvest ? new Date(data.actualHarvest) : null,
    } });
    res.status(201).json({ batch });
  } catch (err) { next(err); }
});

portalRouter.patch('/farmer/batches/:batchId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = batchFields.partial().parse(req.body);
    const batch = await prisma.cropBatch.findFirst({ where: { id: req.params.batchId as string, farm: { userId: req.user!.id } } });
    if (!batch) { res.status(404).json({ error: 'Crop batch not found.' }); return; }
    if (data.cropId && !await prisma.crop.findFirst({ where: { id: data.cropId, farmId: batch.farmId } })) {
      res.status(400).json({ error: 'Choose a crop belonging to this farm.' }); return;
    }
    const plantedAt = data.plantedAt === undefined ? batch.plantedAt : data.plantedAt ? new Date(data.plantedAt) : null;
    const expectedHarvest = data.expectedHarvest === undefined ? batch.expectedHarvest : data.expectedHarvest ? new Date(data.expectedHarvest) : null;
    const actualHarvest = data.actualHarvest === undefined ? batch.actualHarvest : data.actualHarvest ? new Date(data.actualHarvest) : null;
    if (plantedAt && expectedHarvest && expectedHarvest < plantedAt) { res.status(400).json({ error: 'Expected harvest must be on or after planting date.' }); return; }
    if (plantedAt && actualHarvest && actualHarvest < plantedAt) { res.status(400).json({ error: 'Actual harvest must be on or after planting date.' }); return; }
    res.json({ batch: await prisma.cropBatch.update({ where: { id: batch.id }, data: {
      ...data, plantedAt, expectedHarvest, actualHarvest,
    } }) });
  } catch (err) { next(err); }
});

portalRouter.delete('/farmer/batches/:batchId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const batch = await prisma.cropBatch.findFirst({ where: { id: req.params.batchId as string, farm: { userId: req.user!.id } } });
    if (!batch) { res.status(404).json({ error: 'Crop batch not found.' }); return; }
    await prisma.cropBatch.delete({ where: { id: batch.id } });
    res.json({ message: 'Crop batch deleted.' });
  } catch (err) { next(err); }
});

portalRouter.get('/public/farms/:farmPublicId', async (req, res, next) => {
  try {
    const farm = await prisma.farm.findUnique({ where: { publicFarmId: req.params.farmPublicId as string }, select: {
      publicFarmId: true, name: true, city: true, district: true, state: true, traceabilityPublic: true,
      batches: { where: { publiclyApproved: true }, orderBy: [{ plantedAt: 'desc' }, { createdAt: 'desc' }], select: {
        batchId: true, cropName: true, plantedAt: true, expectedHarvest: true, actualHarvest: true,
        quantity: true, quantityUnit: true, status: true, notes: true,
      } },
    } });
    if (!farm?.traceabilityPublic) { res.status(404).json({ error: 'Public farm record not found.' }); return; }
    res.json({ farm: {
      farmId: farm.publicFarmId, name: farm.name,
      location: [farm.city, farm.district, farm.state].filter(Boolean),
      batches: farm.batches,
    } });
  } catch (err) { next(err); }
});

portalRouter.get('/farmer/buyers', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const filters = buyerSearchInput.parse(req.query);
    const farmerCrops = await prisma.crop.findMany({ where: { farm: { userId: req.user!.id } }, select: { name: true } });
    const crops = [...new Set(farmerCrops.map((crop) => crop.name.trim()).filter(Boolean))];
    const buyers = await prisma.buyerProfile.findMany({
      where: { produceCategories: { not: null }, user: { role: 'BUYER', status: 'ACTIVE', emailVerifiedAt: { not: null } } },
      select: {
        businessName: true, buyerCategory: true, contactPerson: true, businessLocation: true,
        preferredRegions: true, produceCategories: true, minQuantity: true, maxQuantity: true, preferredUnit: true,
        verificationStatus: true,
        user: { select: { id: true, fullName: true, email: true, emailVerifiedAt: true, phone: true, phoneVerifiedAt: true } },
      },
    });
    const searchCrop = filters.crop?.toLocaleLowerCase();
    const searchLocation = filters.location?.toLocaleLowerCase();
    const relevant = buyers.map((buyer) => {
      const categories = buyer.produceCategories!.split(/[,;|\n]/).map((item) => item.trim()).filter(Boolean);
      const matchedCrops = crops.filter((crop) => categories.some((category) => category.toLocaleLowerCase().includes(crop.toLocaleLowerCase()) || crop.toLocaleLowerCase().includes(category.toLocaleLowerCase())));
      return { buyer, categories, matchedCrops };
    }).filter(({ buyer, matchedCrops }) => matchedCrops.length > 0 &&
      (!searchCrop || matchedCrops.some((crop) => crop.toLocaleLowerCase() === searchCrop)) &&
      (!searchLocation || (buyer.businessLocation || '').toLocaleLowerCase().includes(searchLocation))
    ).map(({ buyer, categories, matchedCrops }) => ({
      id: buyer.user.id, name: buyer.user.fullName, businessName: buyer.businessName, buyerCategory: buyer.buyerCategory,
      contactPerson: buyer.contactPerson, location: buyer.businessLocation, preferredRegions: buyer.preferredRegions,
      interestedCrops: categories, matchedCrops, minQuantity: buyer.minQuantity, maxQuantity: buyer.maxQuantity,
      preferredUnit: buyer.preferredUnit, verificationStatus: buyer.verificationStatus,
      email: buyer.user.emailVerifiedAt ? buyer.user.email : null,
      phone: buyer.user.phoneVerifiedAt ? buyer.user.phone : null,
      emailVerified: Boolean(buyer.user.emailVerifiedAt), phoneVerified: Boolean(buyer.user.phoneVerifiedAt),
    }));
    res.json({ crops, buyers: relevant });
  } catch (err) { next(err); }
});

portalRouter.get('/farmer/transactions', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const records = await prisma.farmerTransaction.findMany({
      where: { farmerId: req.user!.id }, orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        buyer: { select: { fullName: true, email: true, emailVerifiedAt: true, buyerProfile: { select: { businessName: true } } } },
        farm: { select: { name: true } }, crop: { select: { name: true } }, batch: { select: { batchId: true, cropName: true } },
      },
    });
    const transactions = records.map((record) => {
      const { email, emailVerifiedAt, ...buyer } = record.buyer;
      return { ...record, buyer: { ...buyer, email: emailVerifiedAt ? email : null } };
    });
    res.json({ transactions });
  } catch (err) { next(err); }
});

portalRouter.post('/farmer/transactions', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = transactionFields.parse(req.body);
    const farm = await prisma.farm.findFirst({ where: { id: data.farmId, userId: req.user!.id } });
    if (!farm) { res.status(404).json({ error: 'Farm not found.' }); return; }
    const buyer = await prisma.user.findFirst({ where: { id: data.buyerId, role: 'BUYER', status: 'ACTIVE', emailVerifiedAt: { not: null } } });
    if (!buyer) { res.status(404).json({ error: 'Verified buyer not found.' }); return; }
    if (data.cropId && !await prisma.crop.findFirst({ where: { id: data.cropId, farmId: farm.id } })) { res.status(400).json({ error: 'Choose a crop belonging to this farm.' }); return; }
    if (data.cropBatchId && !await prisma.cropBatch.findFirst({ where: { id: data.cropBatchId, farmId: farm.id } })) { res.status(400).json({ error: 'Choose a batch belonging to this farm.' }); return; }
    const transaction = await prisma.farmerTransaction.create({ data: {
      ...data, farmerId: req.user!.id, transactionDate: data.transactionDate ? new Date(data.transactionDate) : new Date(),
      currency: data.currency?.toUpperCase() || null,
    } });
    res.status(201).json({ transaction });
  } catch (err) { next(err); }
});

portalRouter.patch('/farmer/transactions/:transactionId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = transactionFields.partial().parse(req.body);
    const existing = await prisma.farmerTransaction.findFirst({ where: { id: req.params.transactionId as string, farmerId: req.user!.id } });
    if (!existing) { res.status(404).json({ error: 'Transaction not found.' }); return; }
    const farmId = data.farmId || existing.farmId;
    if (data.farmId && !await prisma.farm.findFirst({ where: { id: farmId, userId: req.user!.id } })) { res.status(404).json({ error: 'Farm not found.' }); return; }
    if (data.buyerId && !await prisma.user.findFirst({ where: { id: data.buyerId, role: 'BUYER', status: 'ACTIVE', emailVerifiedAt: { not: null } } })) { res.status(404).json({ error: 'Verified buyer not found.' }); return; }
    if (data.cropId && !await prisma.crop.findFirst({ where: { id: data.cropId, farmId } })) { res.status(400).json({ error: 'Choose a crop belonging to this farm.' }); return; }
    if (data.cropBatchId && !await prisma.cropBatch.findFirst({ where: { id: data.cropBatchId, farmId } })) { res.status(400).json({ error: 'Choose a batch belonging to this farm.' }); return; }
    const transaction = await prisma.farmerTransaction.update({ where: { id: existing.id }, data: {
      ...data, currency: data.currency === undefined ? undefined : data.currency?.toUpperCase() || null,
      transactionDate: data.transactionDate ? new Date(data.transactionDate) : undefined,
    } });
    res.json({ transaction });
  } catch (err) { next(err); }
});

portalRouter.delete('/farmer/transactions/:transactionId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const existing = await prisma.farmerTransaction.findFirst({ where: { id: req.params.transactionId as string, farmerId: req.user!.id } });
    if (!existing) { res.status(404).json({ error: 'Transaction not found.' }); return; }
    await prisma.farmerTransaction.delete({ where: { id: existing.id } });
    res.json({ message: 'Transaction deleted.' });
  } catch (err) { next(err); }
});

portalRouter.delete('/farmer/farms/:farmId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const owned = await prisma.farm.findFirst({ where: { id: (req.params.farmId as string), userId: req.user!.id } });
    if (!owned) { res.status(404).json({ error: 'Farm not found.' }); return; }
    await prisma.farm.delete({ where: { id: owned.id } });
    res.json({ message: 'Farm deleted.' });
  } catch (err) { next(err); }
});

portalRouter.post('/farmer/farms/:farmId/zones', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = zoneInput.parse(req.body);
    const farm = await prisma.farm.findFirst({ where: { id: (req.params.farmId as string), userId: req.user!.id } });
    if (!farm) { res.status(404).json({ error: 'Farm not found.' }); return; }
    const zone = await prisma.zone.create({ data: { ...data, farmId: farm.id } });
    res.status(201).json({ zone });
  } catch (err) { next(err); }
});

portalRouter.patch('/farmer/zones/:zoneId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = zoneInput.partial().parse(req.body);
    const zone = await prisma.zone.findFirst({ where: { id: (req.params.zoneId as string), farm: { userId: req.user!.id } } });
    if (!zone) { res.status(404).json({ error: 'Zone not found.' }); return; }
    res.json({ zone: await prisma.zone.update({ where: { id: zone.id }, data }) });
  } catch (err) { next(err); }
});

portalRouter.delete('/farmer/zones/:zoneId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const zone = await prisma.zone.findFirst({ where: { id: (req.params.zoneId as string), farm: { userId: req.user!.id } } });
    if (!zone) { res.status(404).json({ error: 'Zone not found.' }); return; }
    await prisma.zone.delete({ where: { id: zone.id } });
    res.json({ message: 'Zone deleted.' });
  } catch (err) { next(err); }
});

portalRouter.post('/farmer/crops', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = cropInput.parse(req.body);
    const farm = await prisma.farm.findFirst({ where: { id: data.farmId, userId: req.user!.id } });
    if (!farm) { res.status(404).json({ error: 'Farm not found.' }); return; }
    if (data.zoneId) {
      const zone = await prisma.zone.findFirst({ where: { id: data.zoneId, farmId: farm.id } });
      if (!zone) { res.status(400).json({ error: 'Choose a zone belonging to this farm.' }); return; }
    }
    const crop = await prisma.crop.create({ data: { ...data, plantedAt: data.plantedAt ? new Date(data.plantedAt) : null, expectedHarvest: data.expectedHarvest ? new Date(data.expectedHarvest) : null } });
    res.status(201).json({ crop });
  } catch (err) { next(err); }
});

portalRouter.patch('/farmer/crops/:cropId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const data = cropFields.omit({ farmId: true }).partial().parse(req.body);
    const crop = await prisma.crop.findFirst({ where: { id: (req.params.cropId as string), farm: { userId: req.user!.id } } });
    if (!crop) { res.status(404).json({ error: 'Crop not found.' }); return; }
    if (data.zoneId) {
      const zone = await prisma.zone.findFirst({ where: { id: data.zoneId, farmId: crop.farmId } });
      if (!zone) { res.status(400).json({ error: 'Choose a zone belonging to this farm.' }); return; }
    }
    res.json({ crop: await prisma.crop.update({ where: { id: crop.id }, data: { ...data, plantedAt: data.plantedAt === undefined ? undefined : data.plantedAt ? new Date(data.plantedAt) : null, expectedHarvest: data.expectedHarvest === undefined ? undefined : data.expectedHarvest ? new Date(data.expectedHarvest) : null } }) });
  } catch (err) { next(err); }
});

portalRouter.delete('/farmer/crops/:cropId', requireAuth, requireRole('FARMER'), async (req, res, next) => {
  try {
    const crop = await prisma.crop.findFirst({ where: { id: (req.params.cropId as string), farm: { userId: req.user!.id } } });
    if (!crop) { res.status(404).json({ error: 'Crop not found.' }); return; }
    await prisma.crop.delete({ where: { id: crop.id } });
    res.json({ message: 'Crop deleted.' });
  } catch (err) { next(err); }
});

portalRouter.get(
  '/buyer/dashboard',
  requireAuth,
  requireRole('BUYER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await prisma.buyerProfile.findUnique({
        where: { userId: req.user!.id },
      });
      res.json({
        portal: 'BUYER',
        user: req.user,
        profile,
        modules: {
          demandBoard: 'Phase 6',
          produceDiscovery: 'Phase 6',
          enquiriesAndNegotiation: 'Phase 6',
          ordersAndFulfilment: 'Phase 6',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

portalRouter.get(
  '/consumer/dashboard',
  requireAuth,
  requireRole('CONSUMER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await prisma.consumerProfile.findUnique({
        where: { userId: req.user!.id },
      });
      res.json({
        portal: 'CONSUMER',
        user: req.user,
        profile,
        modules: {
          produceDiscovery: 'Phase 7',
          qrJourney: 'Phase 5 / Phase 7',
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
