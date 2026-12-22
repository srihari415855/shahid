import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { generateOpaqueToken, hashToken } from '../lib/tokens.js';
import { recordAuditLog } from '../lib/audit.js';
import { getDevOutbox, sendAuthDelivery } from '../lib/delivery.js';
import { requireAuth } from '../middleware/auth.js';
import {
  buyerOnboardingSchema,
  buyerRegisterSchema,
  consumerOnboardingSchema,
  consumerRegisterSchema,
  farmerOnboardingSchema,
  farmerRegisterSchema,
  forgotPasswordSchema,
  loginSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  UserRole,
  verifyEmailSchema,
} from '../validators/auth.validators.js';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 200 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

function getClientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

async function createAndSendVerification(userId: string, email: string, role: UserRole) {
  const { rawToken, tokenHash } = generateOpaqueToken(32);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await prisma.verificationToken.create({
    data: {
      userId,
      channel: 'EMAIL',
      target: email,
      tokenHash,
      expiresAt,
    },
  });

  const portalSlug = role.toLowerCase();
  const actionUrl = `${env.frontendOrigin}/${portalSlug}/verify-email?token=${rawToken}`;
  const delivery = await sendAuthDelivery({
    channel: 'EMAIL',
    recipient: email,
    subject: 'Verify your AGROVERSE account',
    purpose: 'VERIFICATION',
    token: rawToken,
    actionUrl,
  });

  return { delivery, rawToken };
}

async function handleRegistration(
  req: Request,
  res: Response,
  next: NextFunction,
  role: UserRole
): Promise<void> {
  try {
    let parsedData: Record<string, unknown>;
    if (role === 'FARMER') {
      parsedData = farmerRegisterSchema.parse(req.body);
    } else if (role === 'BUYER') {
      parsedData = buyerRegisterSchema.parse(req.body);
    } else {
      parsedData = consumerRegisterSchema.parse(req.body);
    }

    const email = parsedData.email as string;
    const phone = (parsedData.phone as string | undefined) || null;
    const normalizedPhone = phone && phone.trim().length > 0 ? phone.trim() : null;

    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    if (normalizedPhone) {
      const existingPhone = await prisma.user.findUnique({ where: { phone: normalizedPhone } });
      if (existingPhone) {
        res.status(409).json({ error: 'An account with this mobile number already exists.' });
        return;
      }
    }

    const passwordHash = await hashPassword(parsedData.password as string);
    const clientIp = getClientIp(req);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName: parsedData.fullName as string,
          email,
          phone: normalizedPhone,
          passwordHash,
          role,
          status: 'PENDING_VERIFICATION',
          onboardingCompleted: false,
        },
      });

      if (role === 'FARMER') {
        await tx.farmerProfile.create({
          data: {
            userId: created.id,
            farmName: (parsedData.farmName as string | undefined) || null,
            city: parsedData.city as string,
            district: parsedData.district as string,
            state: parsedData.state as string,
          },
        });
      } else if (role === 'BUYER') {
        await tx.buyerProfile.create({
          data: {
            userId: created.id,
            businessName: parsedData.businessName as string,
            buyerCategory: parsedData.buyerCategory as string,
            contactPerson: parsedData.contactPerson as string,
            businessLocation: parsedData.businessLocation as string,
            verificationStatus: 'UNVERIFIED',
          },
        });
      } else {
        await tx.consumerProfile.create({
          data: { userId: created.id },
        });
      }

      await tx.consentRecord.createMany({
        data: [
          {
            userId: created.id,
            policyType: 'TERMS_AND_CONDITIONS',
            policyVersion: env.policyVersion,
            ipAddress: clientIp,
          },
          {
            userId: created.id,
            policyType: 'PRIVACY_POLICY',
            policyVersion: env.policyVersion,
            ipAddress: clientIp,
          },
        ],
      });

      return created;
    });

    const { delivery } = await createAndSendVerification(user.id, user.email, role);

    await recordAuditLog({
      actorId: user.id,
      action: 'USER_REGISTERED',
      resourceType: 'User',
      resourceId: user.id,
      statusChange: 'NONE -> PENDING_VERIFICATION',
      metadata: { role, deliveryMode: delivery.mode },
    });

    res.status(201).json({
      message: 'Registration successful. Please verify your email before signing in.',
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        status: user.status,
      },
      delivery: {
        delivered: delivery.delivered,
        mode: delivery.mode,
      },
    });
  } catch (err) {
    next(err);
  }
}

authRouter.post('/register/farmer', authLimiter, (req, res, next) =>
  handleRegistration(req, res, next, 'FARMER')
);
authRouter.post('/register/buyer', authLimiter, (req, res, next) =>
  handleRegistration(req, res, next, 'BUYER')
);
authRouter.post('/register/consumer', authLimiter, (req, res, next) =>
  handleRegistration(req, res, next, 'CONSUMER')
);

authRouter.post('/verify-email', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token } = verifyEmailSchema.parse(req.body);
    const tokenHash = hashToken(token);

    const record = await prisma.verificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      res.status(400).json({ error: 'Verification token is invalid or has expired.' });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: {
          emailVerifiedAt: new Date(),
          status: record.user.status === 'PENDING_VERIFICATION' ? 'ACTIVE' : record.user.status,
        },
      });
    });

    await recordAuditLog({
      actorId: record.userId,
      action: 'EMAIL_VERIFIED',
      resourceType: 'User',
      resourceId: record.userId,
      statusChange: `${record.user.status} -> ACTIVE`,
    });

    res.json({
      message: 'Email verified successfully. You can now sign in.',
      role: record.user.role,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/resend-verification', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email } = resendVerificationSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });

    if (user && user.status === 'PENDING_VERIFICATION') {
      await createAndSendVerification(user.id, user.email, user.role as UserRole);
      await recordAuditLog({
        actorId: user.id,
        action: 'VERIFICATION_RESENT',
        resourceType: 'User',
        resourceId: user.id,
      });
    }

    res.json({
      message: 'If your account requires verification, a new verification link has been sent.',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password, portal, rememberMe } = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const validPassword = await verifyPassword(password, user.passwordHash);
    if (!validPassword) {
      await recordAuditLog({
        actorId: user.id,
        action: 'LOGIN_FAILED',
        resourceType: 'User',
        resourceId: user.id,
        metadata: { reason: 'INVALID_PASSWORD', portal },
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.status === 'PENDING_VERIFICATION') {
      res.status(403).json({
        error: 'Your account is pending email verification. Please verify your email first.',
        code: 'PENDING_VERIFICATION',
      });
      return;
    }

    if (user.status !== 'ACTIVE') {
      res.status(403).json({
        error: 'Your account is not active. Please contact support.',
        code: user.status,
      });
      return;
    }

    if (user.role !== portal) {
      await recordAuditLog({
        actorId: user.id,
        action: 'LOGIN_PORTAL_MISMATCH',
        resourceType: 'User',
        resourceId: user.id,
        metadata: { attemptedPortal: portal, actualRole: user.role },
      });
      res.status(403).json({
        error: `This account is registered as a ${user.role}. Please sign in through the ${user.role} portal.`,
        code: 'PORTAL_ROLE_MISMATCH',
        actualRole: user.role,
      });
      return;
    }

    const { rawToken, tokenHash } = generateOpaqueToken(32);
    const ttlMs = rememberMe
      ? env.sessionRememberTtlDays * 24 * 60 * 60 * 1000
      : env.sessionTtlHours * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + ttlMs);

    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash,
        rememberMe,
        expiresAt,
        userAgent: (req.headers['user-agent'] || '').slice(0, 200),
        ipAddress: getClientIp(req),
      },
    });

    res.cookie(env.sessionCookieName, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.nodeEnv === 'production',
      expires: expiresAt,
    });

    await recordAuditLog({
      actorId: user.id,
      action: 'LOGIN_SUCCESS',
      resourceType: 'User',
      resourceId: user.id,
      metadata: { portal, rememberMe },
    });

    res.json({
      message: 'Signed in successfully.',
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        status: user.status,
        onboardingCompleted: user.onboardingCompleted,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.user) {
      await prisma.session.update({
        where: { id: req.user.sessionId },
        data: { revokedAt: new Date() },
      });

      await recordAuditLog({
        actorId: req.user.id,
        action: 'LOGOUT',
        resourceType: 'Session',
        resourceId: req.user.sessionId,
      });
    }

    res.clearCookie(env.sessionCookieName);
    res.json({ message: 'Signed out successfully.' });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        onboardingCompleted: true,
        emailVerifiedAt: true,
        createdAt: true,
        farmerProfile: true,
        buyerProfile: true,
        consumerProfile: true,
      },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.put('/onboarding', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const currentUser = req.user!;

    if (currentUser.role === 'FARMER') {
      const data = farmerOnboardingSchema.parse(req.body);
      await prisma.$transaction([
        prisma.farmerProfile.upsert({
          where: { userId: currentUser.id },
          update: data,
          create: { userId: currentUser.id, ...data },
        }),
        prisma.user.update({
          where: { id: currentUser.id },
          data: { onboardingCompleted: true },
        }),
      ]);
    } else if (currentUser.role === 'BUYER') {
      const data = buyerOnboardingSchema.parse(req.body);
      await prisma.$transaction([
        prisma.buyerProfile.upsert({
          where: { userId: currentUser.id },
          update: data,
          create: { userId: currentUser.id, ...data, verificationStatus: 'UNVERIFIED' },
        }),
        prisma.user.update({
          where: { id: currentUser.id },
          data: { onboardingCompleted: true },
        }),
      ]);
    } else {
      const data = consumerOnboardingSchema.parse(req.body);
      await prisma.$transaction([
        prisma.consumerProfile.upsert({
          where: { userId: currentUser.id },
          update: { preferredLocation: data.preferredLocation || null },
          create: { userId: currentUser.id, preferredLocation: data.preferredLocation || null },
        }),
        prisma.user.update({
          where: { id: currentUser.id },
          data: { onboardingCompleted: true },
        }),
      ]);
    }

    await recordAuditLog({
      actorId: currentUser.id,
      action: 'ONBOARDING_COMPLETED',
      resourceType: 'User',
      resourceId: currentUser.id,
      metadata: { role: currentUser.role },
    });

    res.json({ message: 'Onboarding profile saved.', onboardingCompleted: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-password', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });

    if (user && user.status !== 'DISABLED' && user.status !== 'SUSPENDED') {
      const { rawToken, tokenHash } = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });

      const portalSlug = user.role.toLowerCase();
      const actionUrl = `${env.frontendOrigin}/${portalSlug}/reset-password?token=${rawToken}`;
      await sendAuthDelivery({
        channel: 'EMAIL',
        recipient: user.email,
        subject: 'Reset your AGROVERSE password',
        purpose: 'PASSWORD_RESET',
        token: rawToken,
        actionUrl,
      });

      await recordAuditLog({
        actorId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        resourceType: 'User',
        resourceId: user.id,
      });
    }

    // Never disclose whether the email exists
    res.json({
      message: 'If an account exists for that email address, password reset instructions have been sent.',
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token, password } = resetPasswordSchema.parse(req.body);
    const tokenHash = hashToken(token);

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt < new Date()) {
      res.status(400).json({ error: 'Password reset token is invalid or has expired.' });
      return;
    }

    const newHash = await hashPassword(password);

    await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      });

      await tx.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash: newHash },
      });

      // Revoke all existing sessions on password reset
      await tx.session.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    await recordAuditLog({
      actorId: resetRecord.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      resourceType: 'User',
      resourceId: resetRecord.userId,
    });

    res.json({
      message: 'Password reset successfully. Please sign in with your new password.',
    });
  } catch (err) {
    next(err);
  }
});

if (['development', 'test'].includes(env.nodeEnv)) {
  authRouter.get('/dev-outbox', (_req: Request, res: Response) => {
    res.json({
      mode: env.deliveryMode,
      note: 'Development/Test delivery outbox only. Never exposed in production.',
      messages: getDevOutbox(),
    });
  });
}
