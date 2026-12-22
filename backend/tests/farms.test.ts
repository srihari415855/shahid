import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { getDevOutbox } from '../src/lib/delivery.js';

const app = createApp();

async function createFarmer(email: string, phone: string, farmName: string) {
  const agent = request.agent(app);
  const registration = await agent.post('/api/auth/register/farmer').send({
    fullName: `Farmer ${farmName}`,
    email,
    phone,
    password: 'Password@123',
    confirmPassword: 'Password@123',
    farmName,
    city: 'Pune',
    district: 'Pune',
    state: 'Maharashtra',
    acceptTerms: true,
    acceptPrivacy: true,
  });
  expect(registration.status).toBe(201);
  const message = getDevOutbox().find((entry) => entry.recipient === email && entry.purpose === 'VERIFICATION');
  expect(message).toBeDefined();
  expect((await agent.post('/api/auth/verify-email').send({ token: message!.token })).status).toBe(200);
  expect((await agent.post('/api/auth/login').send({ email, password: 'Password@123', portal: 'FARMER' })).status).toBe(200);
  return agent;
}

describe('Farmer farm, zone and crop management', () => {
  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.consentRecord.deleteMany();
    await prisma.passwordResetToken.deleteMany();
    await prisma.verificationToken.deleteMany();
    await prisma.session.deleteMany();
    await prisma.farm.deleteMany();
    await prisma.farmerProfile.deleteMany();
    await prisma.buyerProfile.deleteMany();
    await prisma.consumerProfile.deleteMany();
    await prisma.user.deleteMany();
  });

  it('backfills existing farmer profile details and supports farm, zone and crop CRUD', async () => {
    const farmer = await createFarmer('farm-crud@farm.test', '+919876500111', 'Legacy Green Farm');
    const list = await farmer.get('/api/farmer/farms');
    expect(list.status).toBe(200);
    expect(list.body.farms).toHaveLength(1);
    expect(list.body.farms[0]).toMatchObject({ name: 'Legacy Green Farm', city: 'Pune', district: 'Pune', state: 'Maharashtra' });
    const existingProfile = await prisma.farmerProfile.findFirst();
    expect(existingProfile?.farmName).toBe('Legacy Green Farm');

    const createdFarm = await farmer.post('/api/farmer/farms').send({ name: 'Riverbend Farm', city: 'Satara', acreage: 12.5 });
    expect(createdFarm.status).toBe(201);
    const farmId = createdFarm.body.farm.id as string;
    const farmUpdate = await farmer.patch(`/api/farmer/farms/${farmId}`).send({ state: 'Maharashtra' });
    expect(farmUpdate.status).toBe(200);
    expect(farmUpdate.body.farm.state).toBe('Maharashtra');
    const zoneRes = await farmer.post(`/api/farmer/farms/${farmId}/zones`).send({ name: 'North Field', acreage: 4 });
    expect(zoneRes.status).toBe(201);
    const zoneId = zoneRes.body.zone.id as string;
    const zoneUpdate = await farmer.patch(`/api/farmer/zones/${zoneId}`).send({ name: 'North Orchard' });
    expect(zoneUpdate.status).toBe(200);
    expect(zoneUpdate.body.zone.name).toBe('North Orchard');
    const cropRes = await farmer.post('/api/farmer/crops').send({ farmId, zoneId, name: 'Tomato', variety: 'Arka Rakshak', status: 'GROWING' });
    expect(cropRes.status).toBe(201);

    const updated = await farmer.patch(`/api/farmer/crops/${cropRes.body.crop.id}`).send({ status: 'HARVESTED' });
    expect(updated.status).toBe(200);
    expect(updated.body.crop.status).toBe('HARVESTED');
    const details = await farmer.get('/api/farmer/farms');
    const riverbend = details.body.farms.find((entry: { id: string }) => entry.id === farmId);
    expect(riverbend.zones).toHaveLength(1);
    expect(riverbend.crops[0].name).toBe('Tomato');

    expect((await farmer.delete(`/api/farmer/crops/${cropRes.body.crop.id}`)).status).toBe(200);
    expect((await farmer.delete(`/api/farmer/zones/${zoneId}`)).status).toBe(200);
    expect((await farmer.delete(`/api/farmer/farms/${farmId}`)).status).toBe(200);
  });

  it('isolates records by farmer and rejects invalid data or mismatched zones', async () => {
    const owner = await createFarmer('farm-owner@farm.test', '+919876500112', 'Owner Farm');
    const other = await createFarmer('farm-other@farm.test', '+919876500113', 'Other Farm');
    const farm = await owner.post('/api/farmer/farms').send({ name: 'Private Farm' });
    const farmId = farm.body.farm.id as string;
    const zone = await owner.post(`/api/farmer/farms/${farmId}/zones`).send({ name: 'Private Zone' });

    expect((await other.get('/api/farmer/farms')).body.farms).toHaveLength(1);
    expect((await other.patch(`/api/farmer/farms/${farmId}`).send({ name: 'Stolen' })).status).toBe(404);
    expect((await other.post('/api/farmer/crops').send({ farmId, zoneId: zone.body.zone.id, name: 'Corn' })).status).toBe(404);
    expect((await owner.post(`/api/farmer/farms/${farmId}/zones`).send({ name: 'x' })).status).toBe(400);
    expect((await owner.post('/api/farmer/crops').send({ farmId, zoneId: '0f605c70-bc37-49e7-a931-68e8139f86fc', name: 'Corn' })).status).toBe(400);
  });
});
