import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';

export const guestRouter = Router();

// Strictly read-only public endpoints — only expose farmer-approved public records.
// No emails, phones, private IDs, transactions, or internal account metadata are returned.

guestRouter.get('/public/stats', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [publicFarms, publicBatches, harvestedBatches, growingBatches] = await Promise.all([
      prisma.farm.count({ where: { traceabilityPublic: true } }),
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
    ]);

    res.json({
      stats: {
        publicFarms,
        publicBatches,
        harvestedBatches,
        growingBatches,
      },
    });
  } catch (err) {
    next(err);
  }
});

guestRouter.get('/public/farms', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const farms = await prisma.farm.findMany({
      where: { traceabilityPublic: true },
      orderBy: { createdAt: 'desc' },
      select: {
        publicFarmId: true,
        name: true,
        city: true,
        district: true,
        state: true,
        user: { select: { fullName: true } },
        batches: {
          where: {
            publiclyApproved: true,
            status: { in: ['PLANNED', 'GROWING', 'HARVESTED'] },
          },
          select: { cropName: true },
        },
      },
    });

    const formatted = farms
      .map((farm) => ({
        publicFarmId: farm.publicFarmId,
        name: farm.name,
        farmerName: farm.user.fullName,
        location: [farm.city, farm.district, farm.state].filter(Boolean).join(', '),
        cropCategories: [...new Set(farm.batches.map((b) => b.cropName.trim()).filter(Boolean))],
        availableBatchCount: farm.batches.length,
      }))
      .filter((farm) => {
        if (!search) return true;
        return [farm.name, farm.farmerName, farm.location, farm.cropCategories.join(' ')]
          .join(' ')
          .toLowerCase()
          .includes(search);
      });

    res.json({ farms: formatted });
  } catch (err) {
    next(err);
  }
});

guestRouter.get('/public/products', async (req: Request, res: Response, next: NextFunction) => {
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
      select: {
        batchId: true,
        cropName: true,
        status: true,
        quantity: true,
        quantityUnit: true,
        plantedAt: true,
        expectedHarvest: true,
        actualHarvest: true,
        notes: true,
        farm: {
          select: {
            name: true,
            publicFarmId: true,
            city: true,
            district: true,
            state: true,
            user: { select: { fullName: true } },
          },
        },
        crop: {
          select: { variety: true },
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
        name: b.farm.name,
        publicFarmId: b.farm.publicFarmId,
        location: [b.farm.city, b.farm.district, b.farm.state].filter(Boolean).join(', '),
      },
      farmerName: b.farm.user.fullName,
    }));

    res.json({ products });
  } catch (err) {
    next(err);
  }
});
