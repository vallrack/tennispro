import crypto from 'node:crypto';
import type { AdminUser } from '../src/types/store.ts';

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_FALLBACK_KEY;
}

interface TokenPayload {
  email: string;
  source: AdminUser['source'];
  exp: number;
}

function sign(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createSessionToken(user: AdminUser): string {
  const payload: TokenPayload = {
    email: user.email,
    source: user.source,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token?: string | null): AdminUser | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = sign(encoded);
  const a = Buffer.from(providedSig, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as Partial<TokenPayload>;
    if (!parsed.email || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    const source: AdminUser['source'] =
      parsed.source === 'supabase' || parsed.source === 'env' ? parsed.source : 'local';
    return { email: parsed.email, source };
  } catch {
    return null;
  }
}
