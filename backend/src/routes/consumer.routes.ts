import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { z } from 'zod';

export const consumerRouter = Router();

const consumerProfileUpdateSchema = z.object({
  preferredLocation: z.string().trim().max(160).optional().nullable(),
});

// All consumer routes require authentication and CONSUMER role
consumerRouter.use('/consumer', requireAuth, requireRole('CONSUMER'));

consumerRouter.get('/consumer/summary', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;

    const [profile, availableProducts, harvestedCount, growingCount, publicFarms] = await Promise.all([
      prisma.consumerProfile.findUnique({ where: { userId } }),
      prisma.cropBatch.count({
        where: {
          publiclyApproved: true,
          status: { in: ['PLANNED', 'GROWING', 'HARVESTED'] },
          farm: { traceabilityPublic: true },
        },
      }),
      prisma.cropBatch.count({
        where: {
          publiclyApproved: true,
          status: 'HARVESTED',
          farm: { traceabilityPublic: true },
        },
      }),
      prisma.cropBatch.count({
        where: {
          publiclyApproved: true,
          status: 'GROWING',
          farm: { traceabilityPublic: true },
        },
      }),
      prisma.farm.count({
        where: { traceabilityPublic: true },
      }),
    ]);

    res.json({
      profile,
      stats: {
        availableProducts,
        harvestedCount,
        growingCount,
        publicFarms,
      },
    });
  } catch (err) {
    next(err);
  }
});

consumerRouter.get('/consumer/products', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';

    const batches = await prisma.cropBatch.findMany({
      where: {
        publiclyApproved: true,
        farm: { traceabilityPublic: true },
        ...(statusFilter && ['PLANNED', 'GROWING', 'HARVESTED'].includes(statusFilter)
          ? { status: statusFilter }
          : { status: { in: ['PLANNED', 'GROWING', 'HARVESTED'] } }),
      },
      orderBy: [{ actualHarvest: 'desc' }, { expectedHarvest: 'asc' }, { createdAt: 'desc' }],
      include: {
        farm: {
          select: {
            id: true,
            name: true,
            publicFarmId: true,
            city: true,
            district: true,
            state: true,
            user: {
              select: {
                id: true,
                fullName: true,
              },
            },
          },
        },
        crop: {
          select: {
            name: true,
            variety: true,
          },
        },
      },
    });

    const filtered = search
      ? batches.filter((b) => {
          const haystack = [
            b.cropName,
            b.crop?.variety || '',
            b.farm.name,
            b.farm.city || '',
            b.farm.district || '',
            b.farm.state || '',
            b.farm.user.fullName,
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(search);
        })
      : batches;

    const products = filtered.map((b) => ({
      id: b.id,
      batchId: b.batchId,
      cropName: b.cropName,
      variety: b.crop?.variety || null,
      status: b.status,
      quantity: b.quantity,
      quantityUnit: b.quantityUnit,
      plantedAt: b.plantedAt,
      expectedHarvest: b.expectedHarvest,
      actualHarvest: b.actualHarvest,
      notes: b.notes,
      farm: {
        id: b.farm.id,
        name: b.farm.name,
        publicFarmId: b.farm.publicFarmId,
        location: [b.farm.city, b.farm.district, b.farm.state].filter(Boolean).join(', '),
      },
      farmer: {
        id: b.farm.user.id,
        name: b.farm.user.fullName,
      },
    }));

    res.json({ products });
  } catch (err) {
    next(err);
  }
});

consumerRouter.get('/consumer/farms', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const farms = await prisma.farm.findMany({
      where: { traceabilityPublic: true },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true } },
        batches: {
          where: { publiclyApproved: true, status: { in: ['PLANNED', 'GROWING', 'HARVESTED'] } },
          select: { cropName: true, status: true },
        },
      },
    });

    const records = farms.map((farm) => ({
      id: farm.id,
      publicFarmId: farm.publicFarmId,
      name: farm.name,
      farmerName: farm.user.fullName,
      location: [farm.city, farm.district, farm.state].filter(Boolean).join(', '),
      cropCategories: [...new Set(farm.batches.map((b) => b.cropName.trim()).filter(Boolean))],
      availableBatchCount: farm.batches.length,
    }));

    res.json({ farms: records });
  } catch (err) {
    next(err);
  }
});

consumerRouter.get('/consumer/profile', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await prisma.consumerProfile.findUnique({ where: { userId: req.user!.id } });
    res.json({ user: req.user, profile });
  } catch (err) {
    next(err);
  }
});

consumerRouter.patch('/consumer/profile', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = consumerProfileUpdateSchema.parse(req.body);
    const profile = await prisma.consumerProfile.upsert({
      where: { userId: req.user!.id },
      update: { preferredLocation: data.preferredLocation ?? null },
      create: {
        userId: req.user!.id,
        preferredLocation: data.preferredLocation ?? null,
      },
    });
    res.json({ profile, message: 'Consumer profile updated.' });
  } catch (err) {
    next(err);
  }
});

consumerRouter.get('/consumer/notifications', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await prisma.consumerProfile.findUnique({ where: { userId: req.user!.id } });
    const notifications: Array<{
      id: string;
      type: 'ACCOUNT' | 'MARKETPLACE';
      title: string;
      message: string;
      status: string;
      createdAt: string;
    }> = [];

    if (!req.user!.emailVerifiedAt) {
      notifications.push({
        id: 'consumer-verify-email',
        type: 'ACCOUNT',
        title: 'Verify your email address',
        message: 'Confirm your email address to keep your AGROVERSE consumer account secure.',
        status: 'ACTION_REQUIRED',
        createdAt: new Date().toISOString(),
      });
    }

    if (!profile?.preferredLocation) {
      notifications.push({
        id: 'consumer-set-location',
        type: 'ACCOUNT',
        title: 'Set your preferred location',
        message: 'Add your city or region in My Profile to discover nearby traceable farms.',
        status: 'INFO',
        createdAt: new Date().toISOString(),
      });
    }

    res.json({ notifications });
  } catch (err) {
    next(err);
  }
});
