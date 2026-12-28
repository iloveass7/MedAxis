import { createHash, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import type { Transaction } from '../../lib/prisma.js';

const ACCESS_TOKEN_LIFETIME = '15m';
export const REFRESH_TOKEN_DAYS = 14;

const keyFrom = (secret: string) => new TextEncoder().encode(secret);
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function createAccessToken(userId: string, secret: string): Promise<string> {
  return new SignJWT()
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_LIFETIME)
    .sign(keyFrom(secret));
}

export async function verifyAccessToken(token: string, secret: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, keyFrom(secret), { algorithms: ['HS256'] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

/** Only a hash is stored, so a leaked database does not leak working sessions. */
export async function createRefreshToken(tx: Transaction, userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
  await tx.refreshToken.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
  return token;
}
