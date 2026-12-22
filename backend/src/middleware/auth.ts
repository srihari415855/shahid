import { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { hashToken } from '../lib/tokens.js';
import { UserRole } from '../validators/auth.validators.js';

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  status: string;
  onboardingCompleted: boolean;
  emailVerifiedAt: Date | null;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[env.sessionCookieName] as string | undefined;
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      res.clearCookie(env.sessionCookieName);
      res.status(401).json({ error: 'Session is invalid or has expired.' });
      return;
    }

    if (session.user.status !== 'ACTIVE') {
      res.status(403).json({ error: 'Account is not active.' });
      return;
    }

    req.user = {
      id: session.user.id,
      fullName: session.user.fullName,
      email: session.user.email,
      phone: session.user.phone,
      role: session.user.role as UserRole,
      status: session.user.status,
      onboardingCompleted: session.user.onboardingCompleted,
      emailVerifiedAt: session.user.emailVerifiedAt,
      sessionId: session.id,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: 'You do not have permission to access this resource.',
        code: 'FORBIDDEN_ROLE',
      });
      return;
    }

    next();
  };
}
