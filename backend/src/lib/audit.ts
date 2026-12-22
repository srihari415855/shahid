import { prisma } from './prisma.js';

export interface AuditInput {
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  statusChange?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Appends an immutable audit log record. Never include passwords, raw tokens, or OTPs in metadata.
 */
export async function recordAuditLog(input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      statusChange: input.statusChange ?? null,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    },
  });
}
