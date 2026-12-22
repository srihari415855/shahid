import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 10;

export async function hashPassword(plainText: string): Promise<string> {
  return bcrypt.hash(plainText, BCRYPT_ROUNDS);
}

export async function verifyPassword(plainText: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(plainText, passwordHash);
}
