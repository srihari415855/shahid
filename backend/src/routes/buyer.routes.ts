import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { z } from 'zod';

export const buyerRouter = Router();

const buyerProfileUpdateSchema = z.object({
  businessName: z.string().trim().max(120).optional().nullable(),
  buyerCategory: z
    .enum(['RETAILER', 'WHOLESALER', 'HOTEL', 'PROCESSOR', 'INSTITUTION', 'OTHER'])
    .optional()
    .nullable(),
  contactPerson: z.string().trim().max(120).optional().nullable(),
  businessLocation: z.string().trim().max(160).optional().nullable(),
  preferredRegions: z.string().trim().max(300).optional().nullable(),
  produceCategories: z.string().trim().max(300).optional().nullable(),
  minQuantity: z.number().positive().max(1_000_000_000).optional().nullable(),
  maxQuantity: z.number().positive().max(1_000_000_000).optional().nullable(),
  preferredUnit: z.string().trim().max(24).optional().nullable(),
  qualityRequirements: z.string().trim().max(500).optional().nullable(),
  supplyFrequency: z.string().trim().max(60).optional().nullable(),
});

// All buyer routes require authentication and BUYER role
buyerRouter.use('/buyer', requireAuth, requireRole('BUYER'));

buyerRouter.get('/buyer/summary', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const buyerId = req.user!.id;

    const [profile, transactions, availableProducts, farmersWithPublicFarms] = await Promise.all([
      prisma.buyerProfile.findUnique({ where: { userId: buyerId } }),
      prisma.farmerTransaction.findMany({
        where: { buyerId },
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          quantity: true,
          agreedPrice: true,
          currency: true,
          status: true,
          transactionDate: true,
          updatedAt: true,
        },
      }),
      prisma.cropBatch.count({
        where: {
          publiclyApproved: true,
          status: { in: ['PLANNED', 'GROWING', 'HARVESTED'] },
          farm: { traceabilityPublic: true },
        },
      }),
      prisma.farm.findMany({
        where: { traceabilityPublic: true },
        select: { userId: true },
        distinct: ['userId'],
      }),
    ]);

    const totalOrders = transactions.length;
    const pendingOrders = transactions.filter((t) => t.status === 'PENDING').length;
    const completedOrders = transactions.filter((t) => t.status === 'COMPLETED').length;
    const cancelledOrders = transactions.filter((t) => t.status === 'CANCELLED').length;

    let totalPurchaseValue = 0;
    const currencies = new Set<string>();
    for (const t of transactions) {
      if (t.status !== 'CANCELLED' && t.agreedPrice != null) {
        totalPurchaseValue += t.agreedPrice;
        if (t.currency) currencies.add(t.currency.toUpperCase());
      }
    }

    res.json({
      profile,
      stats: {
        totalOrders,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        totalPurchaseValue,
        currency: currencies.size === 1 ? [...currencies][0] : currencies.size === 0 ? null : 'MIXED',
        availableProducts,
        supplierCount: farmersWithPublicFarms.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

buyerRouter.get('/buyer/orders', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const buyerId = req.user!.id;
    const records = await prisma.farmerTransaction.findMany({
      where: { buyerId },
      orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        farmer: {
          select: {
            id: true,
            fullName: true,
            email: true,
            emailVerifiedAt: true,
            farmerProfile: { select: { farmName: true, city: true, district: true, state: true } },
          },
        },
        farm: {
          select: {
            id: true,
            name: true,
            publicFarmId: true,
            traceabilityPublic: true,
            city: true,
            district: true,
            state: true,
          },
        },
        crop: { select: { id: true, name: true, variety: true } },
        batch: {
          select: {
            id: true,
            batchId: true,
            cropName: true,
            status: true,
            expectedHarvest: true,
            actualHarvest: true,
          },
        },
      },
    });

    const orders = records.map((record) => {
      const { email, emailVerifiedAt, ...farmer } = record.farmer;
      return {
        id: record.id,
        quantity: record.quantity,
        quantityUnit: record.quantityUnit,
        agreedPrice: record.agreedPrice,
        currency: record.currency,
        transactionDate: record.transactionDate,
        status: record.status,
        notes: record.notes,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        farmer: {
          ...farmer,
          email: emailVerifiedAt ? email : null,
        },
        farm: record.farm,
        crop: record.crop,
        batch: record.batch,
      };
    });

    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

buyerRouter.get('/buyer/products', async (req: Request, res: Response, next: NextFunction) => {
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

buyerRouter.get('/buyer/farmers', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const farms = await prisma.farm.findMany({
      where: { traceabilityPublic: true },
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            farmerProfile: { select: { farmName: true, city: true, district: true, state: true } },
          },
        },
        batches: {
          where: { publiclyApproved: true, status: { in: ['PLANNED', 'GROWING', 'HARVESTED'] } },
          select: { cropName: true, status: true },
        },
      },
    });

    const farmerMap = new Map<
      string,
      {
        id: string;
        name: string;
        farmName: string;
        publicFarmId: string | null;
        location: string;
        cropCategories: string[];
        availableBatchCount: number;
        farmsCount: number;
      }
    >();

    for (const farm of farms) {
      const existing = farmerMap.get(farm.user.id);
      const cropNames = farm.batches.map((b) => b.cropName.trim()).filter(Boolean);
      const location = [farm.city, farm.district, farm.state].filter(Boolean).join(', ');
      if (!existing) {
        farmerMap.set(farm.user.id, {
          id: farm.user.id,
          name: farm.user.fullName,
          farmName: farm.name || farm.user.farmerProfile?.farmName || 'Registered Farm',
          publicFarmId: farm.publicFarmId,
          location,
          cropCategories: [...new Set(cropNames)],
          availableBatchCount: farm.batches.length,
          farmsCount: 1,
        });
      } else {
        existing.cropCategories = [...new Set([...existing.cropCategories, ...cropNames])];
        existing.availableBatchCount += farm.batches.length;
        existing.farmsCount += 1;
        if (!existing.location && location) existing.location = location;
        if (!existing.publicFarmId && farm.publicFarmId) existing.publicFarmId = farm.publicFarmId;
      }
    }

    res.json({ farmers: [...farmerMap.values()] });
  } catch (err) {
    next(err);
  }
});

buyerRouter.get('/buyer/profile', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await prisma.buyerProfile.findUnique({ where: { userId: req.user!.id } });
    res.json({ user: req.user, profile });
  } catch (err) {
    next(err);
  }
});

buyerRouter.patch('/buyer/profile', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = buyerProfileUpdateSchema.parse(req.body);
    if (data.minQuantity != null && data.maxQuantity != null && data.minQuantity > data.maxQuantity) {
      res.status(400).json({ error: 'Minimum quantity cannot exceed maximum quantity.' });
      return;
    }

    const profile = await prisma.buyerProfile.upsert({
      where: { userId: req.user!.id },
      update: data,
      create: {
        userId: req.user!.id,
        ...data,
      },
    });

    res.json({ profile, message: 'Business profile updated.' });
  } catch (err) {
    next(err);
  }
});

buyerRouter.get('/buyer/notifications', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const buyerId = req.user!.id;
    const [profile, recentOrders] = await Promise.all([
      prisma.buyerProfile.findUnique({ where: { userId: buyerId } }),
      prisma.farmerTransaction.findMany({
        where: { buyerId },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        include: {
          farm: { select: { name: true } },
          crop: { select: { name: true } },
          batch: { select: { cropName: true } },
        },
      }),
    ]);

    const notifications: Array<{
      id: string;
      type: 'ORDER' | 'ACCOUNT';
      title: string;
      message: string;
      status: string;
      createdAt: string;
    }> = [];

    if (!req.user!.emailVerifiedAt) {
      notifications.push({
        id: 'account-email-verify',
        type: 'ACCOUNT',
        title: 'Verify your email address',
        message: 'Email verification helps farmers trust and discover your business buyer profile.',
        status: 'ACTION_REQUIRED',
        createdAt: new Date().toISOString(),
      });
    }

    if (!profile?.businessName || !profile?.produceCategories) {
      notifications.push({
        id: 'account-profile-incomplete',
        type: 'ACCOUNT',
        title: 'Complete your business profile',
        message: 'Add your business name and produce categories so farmers can match their harvests to you.',
        status: 'INFO',
        createdAt: new Date().toISOString(),
      });
    }

    for (const order of recentOrders) {
      const productName = order.batch?.cropName || order.crop?.name || 'Produce order';
      notifications.push({
        id: `order-${order.id}`,
        type: 'ORDER',
        title: `Order ${order.status.toLowerCase()}`,
        message: `${productName} (${order.quantity}${order.quantityUnit ? ` ${order.quantityUnit}` : ''}) from ${order.farm.name}.`,
        status: order.status,
        createdAt: order.updatedAt.toISOString(),
      });
    }

    res.json({ notifications });
  } catch (err) {
    next(err);
  }
});
