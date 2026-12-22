import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { clearDevOutbox, getDevOutbox } from '../src/lib/delivery.js';

const app = createApp();

async function signedInFarmer(email: string, phone: string) {
  const agent = request.agent(app);
  const registered = await agent.post('/api/auth/register/farmer').send({
    fullName: 'Irrigation Test Farmer', email, phone, password: 'Password@123', confirmPassword: 'Password@123',
    farmName: 'Test Farm', city: 'Pune', district: 'Pune', state: 'Maharashtra', acceptTerms: true, acceptPrivacy: true,
  });
  expect(registered.status).toBe(201);
  const message = getDevOutbox().find((entry) => entry.recipient === email && entry.purpose === 'VERIFICATION');
  expect(message).toBeDefined();
  expect((await agent.post('/api/auth/verify-email').send({ token: message!.token })).status).toBe(200);
  expect((await agent.post('/api/auth/login').send({ email, password: 'Password@123', portal: 'FARMER' })).status).toBe(200);
  return agent;
}

const planBody = (farmId: string, cropId: string, zoneId: string) => ({
  farmId, cropId, zoneId, cropName: 'Tomato', method: 'DRIP', areaAcres: 0.1,
  growthStage: 'VEGETATIVE', soilType: 'SANDY', waterHoldingMmPerM: 100,
  currentMoisturePct: 40, targetMoisturePct: 80, recentRainfallMm: 2,
  temperatureC: 27, humidityPct: 62, cropEtcMmPerDay: 4.5, plantCount: 240,
  flowRateLitresPerMin: 20,
});

describe('Farmer smart irrigation planning and app timer', () => {
  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    clearDevOutbox();
    await prisma.auditLog.deleteMany();
    await prisma.consentRecord.deleteMany();
    await prisma.passwordResetToken.deleteMany();
    await prisma.verificationToken.deleteMany();
    await prisma.session.deleteMany();
    await prisma.irrigationPlan.deleteMany();
    await prisma.farm.deleteMany();
    await prisma.farmerProfile.deleteMany();
    await prisma.buyerProfile.deleteMany();
    await prisma.consumerProfile.deleteMany();
    await prisma.user.deleteMany();
  });

  it('saves manual inputs and a transparent water estimate against existing farm records', async () => {
    const farmer = await signedInFarmer('irrigation-plan@farm.test', '+919876500121');
    const farm = await farmer.post('/api/farmer/farms').send({ name: 'North Farm', acreage: 1 });
    const farmId = farm.body.farm.id as string;
    const zone = await farmer.post(`/api/farmer/farms/${farmId}/zones`).send({ name: 'Tomato Zone', acreage: 0.1 });
    const zoneId = zone.body.zone.id as string;
    const crop = await farmer.post('/api/farmer/crops').send({ farmId, zoneId, name: 'Tomato', status: 'GROWING' });

    const response = await farmer.post('/api/farmer/irrigation/plans').send(planBody(farmId, crop.body.crop.id, zoneId));
    expect(response.status).toBe(201);
    expect(response.body.estimateBasis).toBe('MANUAL_INPUTS');
    expect(response.body.calculation.waterDeficitMm).toBeCloseTo(10.4);
    expect(response.body.plan).toMatchObject({
      farmId, zoneId, cropId: crop.body.crop.id, cropName: 'Tomato', method: 'DRIP',
      recommendedMethod: 'DRIP', waterDeficitMm: 10.4, status: 'CALCULATED', temperatureC: 27,
    });
    expect(response.body.plan.waterRequirementLitres).toBeGreaterThan(0);

    const invalid = await farmer.post('/api/farmer/irrigation/plans').send({ ...planBody(farmId, crop.body.crop.id, zoneId), targetMoisturePct: 20 });
    expect(invalid.status).toBe(400);
    expect((await farmer.get('/api/farmer/irrigation')).body.plans).toHaveLength(1);
  });

  it('starts, manually stops, automatically completes timers and enforces farmer ownership', async () => {
    const owner = await signedInFarmer('irrigation-owner@farm.test', '+919876500122');
    const other = await signedInFarmer('irrigation-other@farm.test', '+919876500123');
    const farm = await owner.post('/api/farmer/farms').send({ name: 'Timer Farm', acreage: 1 });
    const farmId = farm.body.farm.id as string;
    const zone = await owner.post(`/api/farmer/farms/${farmId}/zones`).send({ name: 'East Zone' });
    const crop = await owner.post('/api/farmer/crops').send({ farmId, zoneId: zone.body.zone.id, name: 'Tomato' });
    const created = await owner.post('/api/farmer/irrigation/plans').send(planBody(farmId, crop.body.crop.id, zone.body.zone.id));
    const planId = created.body.plan.id as string;

    expect((await other.post(`/api/farmer/irrigation/plans/${planId}/start`).send({ durationMinutes: 1 })).status).toBe(404);
    const started = await owner.post(`/api/farmer/irrigation/plans/${planId}/start`).send({ durationMinutes: 1 });
    expect(started.status).toBe(200);
    expect(started.body.plan.status).toBe('RUNNING');
    expect(started.body.plan.durationSeconds).toBe(60);
    const stopped = await owner.post(`/api/farmer/irrigation/plans/${planId}/stop`).send();
    expect(stopped.status).toBe(200);
    expect(stopped.body.plan.status).toBe('STOPPED');

    const second = await owner.post('/api/farmer/irrigation/plans').send(planBody(farmId, crop.body.crop.id, zone.body.zone.id));
    const secondId = second.body.plan.id as string;
    expect((await owner.post(`/api/farmer/irrigation/plans/${secondId}/start`).send({ durationMinutes: 1 })).status).toBe(200);
    const paused = await owner.post(`/api/farmer/irrigation/plans/${secondId}/pause`).send();
    expect(paused.status).toBe(200);
    expect(paused.body.plan.status).toBe('PAUSED');
    expect(paused.body.plan.endsAt).toBeNull();
    const pausedRemaining = paused.body.plan.durationSeconds as number;
    const extended = await owner.post(`/api/farmer/irrigation/plans/${secondId}/add-time`).send({ minutes: 5 });
    expect(extended.status).toBe(200);
    expect(extended.body.plan.durationSeconds).toBe(pausedRemaining + 300);
    expect((await owner.post(`/api/farmer/irrigation/plans/${secondId}/add-time`).send({ minutes: 0 })).status).toBe(400);
    const resumed = await owner.post(`/api/farmer/irrigation/plans/${secondId}/resume`).send();
    expect(resumed.status).toBe(200);
    expect(resumed.body.plan.status).toBe('RUNNING');
    expect(new Date(resumed.body.plan.endsAt).getTime()).toBeGreaterThan(Date.now());
    await owner.post(`/api/farmer/irrigation/plans/${secondId}/stop`).send();

    const third = await owner.post('/api/farmer/irrigation/plans').send(planBody(farmId, crop.body.crop.id, zone.body.zone.id));
    const thirdId = third.body.plan.id as string;
    expect((await owner.post(`/api/farmer/irrigation/plans/${thirdId}/start`).send({ durationMinutes: 1 })).status).toBe(200);
    await prisma.irrigationPlan.update({ where: { id: thirdId }, data: { endsAt: new Date(Date.now() - 1000) } });
    const refreshed = await owner.get('/api/farmer/irrigation');
    expect(refreshed.body.plans.find((plan: { id: string }) => plan.id === thirdId).status).toBe('COMPLETED');
    expect((await other.get('/api/farmer/irrigation')).body.plans).toHaveLength(0);
  });
});
