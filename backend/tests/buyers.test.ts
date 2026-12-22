import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { clearDevOutbox, getDevOutbox } from '../src/lib/delivery.js';

const app = createApp();
async function verifiedAgent(role: 'FARMER' | 'BUYER', email: string, phone: string) {
  const agent = request.agent(app);
  const registration = role === 'FARMER'
    ? await agent.post('/api/auth/register/farmer').send({ fullName: 'Test Farmer', email, phone, password: 'Password@123', confirmPassword: 'Password@123', farmName: 'Buyer Test Farm', city: 'Pune', district: 'Pune', state: 'Maharashtra', acceptTerms: true, acceptPrivacy: true })
    : await agent.post('/api/auth/register/buyer').send({ fullName: 'Buyer Contact', email, phone, password: 'Password@123', confirmPassword: 'Password@123', businessName: 'Verified Produce Buyer', buyerCategory: 'WHOLESALER', contactPerson: 'Buyer Contact', businessLocation: 'Mumbai, Maharashtra', acceptTerms: true, acceptPrivacy: true });
  expect(registration.status).toBe(201);
  const token = getDevOutbox().find((message) => message.recipient === email && message.purpose === 'VERIFICATION')!.token;
  expect((await agent.post('/api/auth/verify-email').send({ token })).status).toBe(200);
  expect((await agent.post('/api/auth/login').send({ email, password: 'Password@123', portal: role })).status).toBe(200);
  return agent;
}

describe('Farmer buyer discovery and transaction records', () => {
  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    clearDevOutbox(); await prisma.farmerTransaction.deleteMany(); await prisma.cropBatch.deleteMany(); await prisma.auditLog.deleteMany();
    await prisma.consentRecord.deleteMany(); await prisma.passwordResetToken.deleteMany(); await prisma.verificationToken.deleteMany();
    await prisma.session.deleteMany(); await prisma.farm.deleteMany(); await prisma.farmerProfile.deleteMany();
    await prisma.buyerProfile.deleteMany(); await prisma.consumerProfile.deleteMany(); await prisma.user.deleteMany();
  });

  it('matches verified buyers to registered crops, filters by location, and protects persistent transaction records by farmer', async () => {
    const farmer = await verifiedAgent('FARMER', 'buyer-farmer@farm.test', '+919876500301');
    const otherFarmer = await verifiedAgent('FARMER', 'buyer-other@farm.test', '+919876500302');
    const buyer = await verifiedAgent('BUYER', 'verified-buyer@business.test', '+919876500303');
    const farmerFarm = (await farmer.get('/api/farmer/farms')).body.farms[0];
    const otherFarm = (await otherFarmer.get('/api/farmer/farms')).body.farms[0];
    const crop = await farmer.post('/api/farmer/crops').send({ farmId: farmerFarm.id, name: 'Tomato', status: 'GROWING' });
    const batch = await farmer.post(`/api/farmer/farms/${farmerFarm.id}/batches`).send({ cropId: crop.body.crop.id, cropName: 'Tomato', status: 'GROWING' });
    const buyerUser = await prisma.user.findUniqueOrThrow({ where: { email: 'verified-buyer@business.test' } });
    await prisma.buyerProfile.update({ where: { userId: buyerUser.id }, data: { produceCategories: 'Tomato, Onion', businessLocation: 'Mumbai, Maharashtra' } });

    const matches = await farmer.get('/api/farmer/buyers');
    expect(matches.status).toBe(200);
    expect(matches.body.crops).toContain('Tomato');
    expect(matches.body.buyers).toHaveLength(1);
    expect(matches.body.buyers[0]).toMatchObject({ businessName: 'Verified Produce Buyer', email: 'verified-buyer@business.test', phone: null, matchedCrops: ['Tomato'] });
    expect((await farmer.get('/api/farmer/buyers?crop=Tomato&location=Mumbai')).body.buyers).toHaveLength(1);
    expect((await farmer.get('/api/farmer/buyers?location=Delhi')).body.buyers).toHaveLength(0);

    const created = await farmer.post('/api/farmer/transactions').send({ buyerId: buyerUser.id, farmId: farmerFarm.id, cropId: crop.body.crop.id, cropBatchId: batch.body.batch.id, quantity: 25, quantityUnit: 'kg', agreedPrice: 400, currency: 'inr', transactionDate: '2026-12-18T00:00:00.000Z', status: 'PENDING', notes: 'Pickup agreed' });
    expect(created.status).toBe(201);
    expect(created.body.transaction).toMatchObject({ farmerId: (await prisma.user.findUniqueOrThrow({ where: { email: 'buyer-farmer@farm.test' } })).id, buyerId: buyerUser.id, quantity: 25, currency: 'INR' });
    const recordId = created.body.transaction.id as string;
    expect((await farmer.get('/api/farmer/transactions')).body.transactions).toHaveLength(1);
    expect((await farmer.patch(`/api/farmer/transactions/${recordId}`).send({ status: 'COMPLETED', agreedPrice: 450 })).body.transaction).toMatchObject({ status: 'COMPLETED', agreedPrice: 450 });
    expect((await otherFarmer.get('/api/farmer/transactions')).body.transactions).toHaveLength(0);
    expect((await otherFarmer.patch(`/api/farmer/transactions/${recordId}`).send({ status: 'CANCELLED' })).status).toBe(404);
    expect((await otherFarmer.post('/api/farmer/transactions').send({ buyerId: buyerUser.id, farmId: farmerFarm.id, quantity: 10 })).status).toBe(404);
    expect((await farmer.post('/api/farmer/transactions').send({ buyerId: buyerUser.id, farmId: farmerFarm.id, cropId: crop.body.crop.id, cropBatchId: batch.body.batch.id, quantity: -1 })).status).toBe(400);
    expect((await farmer.delete(`/api/farmer/transactions/${recordId}`)).status).toBe(200);
    expect((await otherFarmer.get(`/api/farmer/farms/${otherFarm.id}/batches`)).body.batches).toHaveLength(0);
  });
});
