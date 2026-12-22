import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { clearDevOutbox, getDevOutbox } from '../src/lib/delivery.js';
import { hashToken } from '../src/lib/tokens.js';

const app = createApp();

describe('AGRINEX Phase 2 — Shared Authentication & Role-Based Access Control', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    clearDevOutbox();
    await prisma.auditLog.deleteMany();
    await prisma.consentRecord.deleteMany();
    await prisma.passwordResetToken.deleteMany();
    await prisma.verificationToken.deleteMany();
    await prisma.session.deleteMany();
    await prisma.farmerProfile.deleteMany();
    await prisma.buyerProfile.deleteMany();
    await prisma.consumerProfile.deleteMany();
    await prisma.user.deleteMany();
  });

  it('allows Guest access to public overview but blocks protected dashboards', async () => {
    const pub = await request(app).get('/api/public/overview');
    expect(pub.status).toBe(200);
    expect(pub.body.accessMode).toBe('GUEST');

    const farmerDash = await request(app).get('/api/farmer/dashboard');
    expect(farmerDash.status).toBe(401);

    const buyerDash = await request(app).get('/api/buyer/dashboard');
    expect(buyerDash.status).toBe(401);

    const consumerDash = await request(app).get('/api/consumer/dashboard');
    expect(consumerDash.status).toBe(401);
  });

  it('enforces validation, consent, and duplicate checks on registration', async () => {
    // Missing consent
    const noConsent = await request(app).post('/api/auth/register/farmer').send({
      fullName: 'Ramesh Patil',
      email: 'ramesh@farm.in',
      phone: '+919876543210',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      city: 'Pune',
      district: 'Pune',
      state: 'Maharashtra',
      acceptTerms: false,
      acceptPrivacy: true,
    });
    expect(noConsent.status).toBe(400);

    // Weak password
    const weakPw = await request(app).post('/api/auth/register/consumer').send({
      fullName: 'Anita Rao',
      email: 'anita@example.com',
      password: 'weak',
      confirmPassword: 'weak',
      acceptTerms: true,
      acceptPrivacy: true,
    });
    expect(weakPw.status).toBe(400);

    // Valid farmer registration
    const valid = await request(app).post('/api/auth/register/farmer').send({
      fullName: 'Ramesh Patil',
      email: 'ramesh@farm.in',
      phone: '+919876543210',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      farmName: 'Patil Organics',
      city: 'Pune',
      district: 'Pune',
      state: 'Maharashtra',
      acceptTerms: true,
      acceptPrivacy: true,
    });
    expect(valid.status).toBe(201);
    expect(valid.body.user.role).toBe('FARMER');
    expect(valid.body.user.status).toBe('PENDING_VERIFICATION');

    // Duplicate email rejected
    const dup = await request(app).post('/api/auth/register/buyer').send({
      fullName: 'Other User',
      email: 'ramesh@farm.in',
      phone: '+919999999999',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessName: 'AgroBiz',
      buyerCategory: 'WHOLESALER',
      contactPerson: 'Other User',
      businessLocation: 'Mumbai',
      acceptTerms: true,
      acceptPrivacy: true,
    });
    expect(dup.status).toBe(409);
  });

  it('requires email verification before login and supports single-use verification tokens', async () => {
    await request(app).post('/api/auth/register/farmer').send({
      fullName: 'Suresh Kumar',
      email: 'suresh@farm.in',
      phone: '+919876500001',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      city: 'Nashik',
      district: 'Nashik',
      state: 'Maharashtra',
      acceptTerms: true,
      acceptPrivacy: true,
    });

    // Cannot login before verification
    const unverifiedLogin = await request(app).post('/api/auth/login').send({
      email: 'suresh@farm.in',
      password: 'Password@123',
      portal: 'FARMER',
    });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.code).toBe('PENDING_VERIFICATION');

    const msg = getDevOutbox().find((m) => m.recipient === 'suresh@farm.in' && m.purpose === 'VERIFICATION');
    expect(msg).toBeDefined();

    // Verify email
    const verifyRes = await request(app).post('/api/auth/verify-email').send({
      token: msg!.token,
    });
    expect(verifyRes.status).toBe(200);

    // Reusing same token fails
    const reuseRes = await request(app).post('/api/auth/verify-email').send({
      token: msg!.token,
    });
    expect(reuseRes.status).toBe(400);

    // Now login succeeds
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'suresh@farm.in',
      password: 'Password@123',
      portal: 'FARMER',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['set-cookie']).toBeDefined();
  });

  it('issues a fresh resend token, verifies the latest token, rejects invalid and reused tokens, and then allows login', async () => {
    const registration = await request(app).post('/api/auth/register/farmer').send({
      fullName: 'Verification Flow Farmer',
      email: 'verification-flow@farm.test',
      phone: '+919876500002',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      farmName: 'Flow Farm',
      city: 'Nashik',
      district: 'Nashik',
      state: 'Maharashtra',
      acceptTerms: true,
      acceptPrivacy: true,
    });
    expect(registration.status).toBe(201);

    const verificationMessages = () => getDevOutbox().filter(
      (message) => message.recipient === 'verification-flow@farm.test' && message.purpose === 'VERIFICATION'
    );
    const firstMessage = verificationMessages()[0];
    expect(Boolean(firstMessage)).toBe(true);
    const firstHash = hashToken(firstMessage!.token);
    const firstRecord = await prisma.verificationToken.findUnique({ where: { tokenHash: firstHash } });
    expect(Boolean(firstRecord && !firstRecord.usedAt && firstRecord.expiresAt > new Date())).toBe(true);

    const badTokenResponse = await request(app).post('/api/auth/verify-email').send({
      token: 'invalid-verification-token-value',
    });
    expect(badTokenResponse.status).toBe(400);

    const resend = await request(app).post('/api/auth/resend-verification').send({
      email: 'verification-flow@farm.test',
    });
    expect(resend.status).toBe(200);

    const messagesAfterResend = verificationMessages();
    expect(messagesAfterResend.length).toBe(2);
    const latestMessage = messagesAfterResend.at(-1)!;
    const latestHash = hashToken(latestMessage.token);
    const latestRecord = await prisma.verificationToken.findUnique({ where: { tokenHash: latestHash } });
    expect(firstHash !== latestHash).toBe(true);
    expect(Boolean(latestRecord && !latestRecord.usedAt && latestRecord.expiresAt > new Date())).toBe(true);

    const verification = await request(app).post('/api/auth/verify-email').send({ token: latestMessage.token });
    expect(verification.status).toBe(200);

    const account = await prisma.user.findUnique({ where: { email: 'verification-flow@farm.test' } });
    expect(account?.status).toBe('ACTIVE');
    expect(Boolean(account?.emailVerifiedAt)).toBe(true);

    const repeatResend = await request(app).post('/api/auth/resend-verification').send({
      email: 'verification-flow@farm.test',
    });
    expect(repeatResend.status).toBe(200);
    expect(verificationMessages().length).toBe(2);

    const reusedToken = await request(app).post('/api/auth/verify-email').send({ token: latestMessage.token });
    expect(reusedToken.status).toBe(400);

    const login = await request(app).post('/api/auth/login').send({
      email: 'verification-flow@farm.test',
      password: 'Password@123',
      portal: 'FARMER',
    });
    expect(login.status).toBe(200);
  });

  it('prevents cross-role portal login and enforces backend RBAC across FARMER, BUYER, and CONSUMER', async () => {
    // Register & verify Farmer
    await request(app).post('/api/auth/register/farmer').send({
      fullName: 'Farmer One',
      email: 'farmer1@agrinex.test',
      phone: '+919111111111',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      city: 'Pune',
      district: 'Pune',
      state: 'Maharashtra',
      acceptTerms: true,
      acceptPrivacy: true,
    });
    const farmerToken = getDevOutbox().find((m) => m.recipient === 'farmer1@agrinex.test')!.token;
    await request(app).post('/api/auth/verify-email').send({ token: farmerToken });

    // Register & verify Buyer
    await request(app).post('/api/auth/register/buyer').send({
      fullName: 'Buyer One',
      email: 'buyer1@agrinex.test',
      phone: '+919222222222',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      businessName: 'FreshCorp',
      buyerCategory: 'RETAILER',
      contactPerson: 'Buyer One',
      businessLocation: 'Mumbai',
      acceptTerms: true,
      acceptPrivacy: true,
    });
    const buyerToken = getDevOutbox().find((m) => m.recipient === 'buyer1@agrinex.test')!.token;
    await request(app).post('/api/auth/verify-email').send({ token: buyerToken });

    // Farmer cannot sign in via Buyer or Consumer portal
    const crossLogin = await request(app).post('/api/auth/login').send({
      email: 'farmer1@agrinex.test',
      password: 'Password@123',
      portal: 'BUYER',
    });
    expect(crossLogin.status).toBe(403);
    expect(crossLogin.body.code).toBe('PORTAL_ROLE_MISMATCH');

    // Farmer signs in via Farmer portal
    const farmerAgent = request.agent(app);
    const fLogin = await farmerAgent.post('/api/auth/login').send({
      email: 'farmer1@agrinex.test',
      password: 'Password@123',
      portal: 'FARMER',
    });
    expect(fLogin.status).toBe(200);

    // Farmer can access farmer dashboard, NOT buyer or consumer dashboards
    expect((await farmerAgent.get('/api/farmer/dashboard')).status).toBe(200);
    expect((await farmerAgent.get('/api/buyer/dashboard')).status).toBe(403);
    expect((await farmerAgent.get('/api/consumer/dashboard')).status).toBe(403);

    // Buyer signs in via Buyer portal
    const buyerAgent = request.agent(app);
    const bLogin = await buyerAgent.post('/api/auth/login').send({
      email: 'buyer1@agrinex.test',
      password: 'Password@123',
      portal: 'BUYER',
    });
    expect(bLogin.status).toBe(200);
    expect(bLogin.body.user.role).toBe('BUYER');

    // Buyer can access buyer dashboard, NOT farmer or consumer dashboards
    expect((await buyerAgent.get('/api/buyer/dashboard')).status).toBe(200);
    expect((await buyerAgent.get('/api/farmer/dashboard')).status).toBe(403);
    expect((await buyerAgent.get('/api/consumer/dashboard')).status).toBe(403);

    // Buyer onboarding rejects inverted quantity range (BUG-003)
    const inverted = await buyerAgent.put('/api/auth/onboarding').send({
      businessName: 'FreshCorp Updated',
      buyerCategory: 'WHOLESALER',
      contactPerson: 'Buyer One',
      businessLocation: 'Mumbai, MH',
      minQuantity: 500,
      maxQuantity: 100,
    });
    expect(inverted.status).toBe(400);

    // Buyer onboarding keeps verificationStatus UNVERIFIED
    const obRes = await buyerAgent.put('/api/auth/onboarding').send({
      businessName: 'FreshCorp Updated',
      buyerCategory: 'WHOLESALER',
      contactPerson: 'Buyer One',
      businessLocation: 'Mumbai, MH',
      preferredRegions: 'Pune, Nashik',
      produceCategories: 'Tomatoes, Onions',
      minQuantity: 100,
      maxQuantity: 5000,
      preferredUnit: 'kg',
    });
    expect(obRes.status).toBe(200);
    const bDash = await buyerAgent.get('/api/buyer/dashboard');
    expect(bDash.body.profile.verificationStatus).toBe('UNVERIFIED');
  });

  it('supports forgot password, single-use reset, session revocation, and logout', async () => {
    await request(app).post('/api/auth/register/consumer').send({
      fullName: 'Consumer One',
      email: 'consumer1@agrinex.test',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      acceptTerms: true,
      acceptPrivacy: true,
    });
    const vToken = getDevOutbox().find((m) => m.recipient === 'consumer1@agrinex.test')!.token;
    await request(app).post('/api/auth/verify-email').send({ token: vToken });

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'consumer1@agrinex.test',
      password: 'Password@123',
      portal: 'CONSUMER',
    });
    expect((await agent.get('/api/auth/me')).status).toBe(200);

    // Forgot password for unknown email returns same generic 200
    const unknownForgot = await request(app).post('/api/auth/forgot-password').send({
      email: 'nobody@agrinex.test',
    });
    expect(unknownForgot.status).toBe(200);

    // Forgot password for real user
    const forgot = await request(app).post('/api/auth/forgot-password').send({
      email: 'consumer1@agrinex.test',
    });
    expect(forgot.status).toBe(200);

    const resetMsg = getDevOutbox().find(
      (m) => m.recipient === 'consumer1@agrinex.test' && m.purpose === 'PASSWORD_RESET'
    );
    expect(resetMsg).toBeDefined();

    // Reset password
    const resetRes = await request(app).post('/api/auth/reset-password').send({
      token: resetMsg!.token,
      password: 'NewPassword@456',
      confirmPassword: 'NewPassword@456',
    });
    expect(resetRes.status).toBe(200);

    // Existing session was revoked on password reset
    expect((await agent.get('/api/auth/me')).status).toBe(401);

    // Old password fails
    const oldLogin = await agent.post('/api/auth/login').send({
      email: 'consumer1@agrinex.test',
      password: 'Password@123',
      portal: 'CONSUMER',
    });
    expect(oldLogin.status).toBe(401);

    // New password works, then logout revokes session
    const newLogin = await agent.post('/api/auth/login').send({
      email: 'consumer1@agrinex.test',
      password: 'NewPassword@456',
      portal: 'CONSUMER',
    });
    expect(newLogin.status).toBe(200);
    expect((await agent.post('/api/auth/logout')).status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('returns 400 for malformed JSON (BUG-001) and 413 for oversized payloads (BUG-002)', async () => {
    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error).toBe('Invalid JSON payload.');

    const oversized = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(1_200_000), portal: 'FARMER' }));
    expect(oversized.status).toBe(413);
    expect(oversized.body.error).toBe('Request payload is too large.');
  });
});
