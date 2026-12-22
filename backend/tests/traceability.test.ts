import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { getDevOutbox } from '../src/lib/delivery.js';

const app = createApp();
async function signedInFarmer(email: string, phone: string) {
  const agent = request.agent(app);
  expect((await agent.post('/api/auth/register/farmer').send({
    fullName: 'Traceability Farmer', email, phone, password: 'Password@123', confirmPassword: 'Password@123',
    farmName: 'Traceability Farm', city: 'Pune', district: 'Pune', state: 'Maharashtra', acceptTerms: true, acceptPrivacy: true,
  })).status).toBe(201);
  const token = getDevOutbox().find((entry) => entry.recipient === email && entry.purpose === 'VERIFICATION')!.token;
  expect((await agent.post('/api/auth/verify-email').send({ token })).status).toBe(200);
  expect((await agent.post('/api/auth/login').send({ email, password: 'Password@123', portal: 'FARMER' })).status).toBe(200);
  return agent;
}

describe('Farm IDs, public traceability and crop batches', () => {
  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    await prisma.cropBatch.deleteMany();
    await prisma.auditLog.deleteMany(); await prisma.consentRecord.deleteMany(); await prisma.passwordResetToken.deleteMany();
    await prisma.verificationToken.deleteMany(); await prisma.session.deleteMany(); await prisma.farm.deleteMany();
    await prisma.farmerProfile.deleteMany(); await prisma.buyerProfile.deleteMany(); await prisma.consumerProfile.deleteMany(); await prisma.user.deleteMany();
  });

  it('backfills unique permanent IDs and supports private/public batch history', async () => {
    const owner = await signedInFarmer('trace-owner@farm.test', '+919876500211');
    const another = await signedInFarmer('trace-other@farm.test', '+919876500212');
    const list = await owner.get('/api/farmer/farms');
    const farm = list.body.farms[0];
    expect(farm.publicFarmId).toMatch(/^AGV-[A-F0-9]{16}$/);
    const otherFarm = (await another.get('/api/farmer/farms')).body.farms[0];
    expect(otherFarm.publicFarmId).not.toBe(farm.publicFarmId);

    const crop = await owner.post('/api/farmer/crops').send({ farmId: farm.id, name: 'Tomato', status: 'GROWING' });
    const batchResponse = await owner.post(`/api/farmer/farms/${farm.id}/batches`).send({
      cropId: crop.body.crop.id, cropName: 'Tomato', plantedAt: '2026-01-02T00:00:00.000Z',
      expectedHarvest: '2026-04-02T00:00:00.000Z', quantity: 120, quantityUnit: 'kg', status: 'GROWING',
      publiclyApproved: true, notes: 'Approved harvest record',
    });
    expect(batchResponse.status).toBe(201);
    const batch = batchResponse.body.batch;
    expect(batch.batchId).toMatch(/^AGVB-[A-F0-9]{16}$/);
    const privateBatch = await owner.post(`/api/farmer/farms/${farm.id}/batches`).send({ cropName: 'Private Maize', status: 'PLANNED' });
    expect(privateBatch.status).toBe(201);
    expect((await owner.get('/api/farmer/farms')).body.farms[0].publicFarmId).toBe(farm.publicFarmId);
    expect((await owner.patch(`/api/farmer/farms/${farm.id}`).send({ name: 'Renamed Farm' })).body.farm.publicFarmId).toBe(farm.publicFarmId);

    expect((await request(app).get(`/api/public/farms/${farm.publicFarmId}`)).status).toBe(404);
    expect((await owner.patch(`/api/farmer/batches/${batch.id}`).send({ publiclyApproved: false })).status).toBe(200);
    expect((await owner.patch(`/api/farmer/batches/${batch.id}`).send({ publiclyApproved: true })).status).toBe(200);
    expect((await owner.patch(`/api/farmer/farms/${farm.id}`).send({ traceabilityPublic: true })).status).toBe(200);
    const publicRecord = await request(app).get(`/api/public/farms/${farm.publicFarmId}`);
    expect(publicRecord.status).toBe(200);
    expect(publicRecord.body.farm).toMatchObject({ farmId: farm.publicFarmId, name: 'Renamed Farm' });
    expect(publicRecord.body.farm.batches[0]).toMatchObject({ batchId: batch.batchId, cropName: 'Tomato', notes: 'Approved harvest record' });
    expect(publicRecord.body.farm.batches).toHaveLength(1);
    expect(publicRecord.body.farm.batches.some((entry: { batchId: string }) => entry.batchId === privateBatch.body.batch.batchId)).toBe(false);
    expect(JSON.stringify(publicRecord.body)).not.toMatch(/email|password|userId|irrigation/i);

    expect((await another.patch(`/api/farmer/batches/${batch.id}`).send({ status: 'HARVESTED' })).status).toBe(404);
    expect((await another.get(`/api/farmer/farms/${farm.id}/batches`)).status).toBe(404);
    expect((await owner.patch(`/api/farmer/batches/${batch.id}`).send({ actualHarvest: '2025-12-01T00:00:00.000Z' })).status).toBe(400);
    const history = await owner.get(`/api/farmer/farms/${farm.id}/batches`);
    expect(history.body.batches).toHaveLength(2);
    expect((await owner.delete(`/api/farmer/batches/${batch.id}`)).status).toBe(200);
  });
});
