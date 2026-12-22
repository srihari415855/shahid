import crypto from 'crypto';

/**
 * Generates a cryptographically secure opaque token and its SHA-256 hash.
 * Only the hash is stored in the database; the raw token is returned to the caller/user.
 */
export function generateOpaqueToken(bytes = 32): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(bytes).toString('hex');
  const tokenHash = hashToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
