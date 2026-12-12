import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Yönetim paneli girişi. Şifre veritabanında değil, sunucu ortam
 * değişkeninde durur:
 *   ADMIN_PASSWORD=en-az-12-karakter-guclu-bir-sifre
 *   ADMIN_SESSION_SECRET=istege-bagli-uzun-rastgele-metin
 * Token durumsuzdur (HMAC imzalı, süreli). Şifre ya da gizli anahtar
 * değişince eski oturumların hepsi geçersiz olur.
 */
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

export function adminPassword(): string | null {
  const p = process.env.ADMIN_PASSWORD?.trim();
  return p && p.length >= ADMIN_PASSWORD_MIN_LENGTH ? p : null;
}

function secret(password: string): Buffer {
  const extra = process.env.ADMIN_SESSION_SECRET ?? '';
  return createHash('sha256').update(`uff-admin:${extra}:${password}`).digest();
}

const sha = (s: string) => createHash('sha256').update(s).digest();

/** Sabit sürede karşılaştırır (uzunluk farkı da sızmaz). */
export function passwordMatches(input: string, password: string): boolean {
  return timingSafeEqual(sha(input), sha(password));
}

export function signAdminToken(
  password: string,
  now = Date.now(),
): { token: string; expiresAt: Date } {
  const exp = now + ADMIN_TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ a: 1, exp })).toString(
    'base64url',
  );
  const sig = createHmac('sha256', secret(password))
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt: new Date(exp) };
}

export function verifyAdminToken(
  token: string | null | undefined,
  password: string,
  now = Date.now(),
): boolean {
  if (!token) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = createHmac('sha256', secret(password))
    .update(payload)
    .digest();
  const actual = Buffer.from(sig, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return false;
  try {
    const { a, exp } = JSON.parse(
      Buffer.from(payload, 'base64url').toString(),
    ) as { a?: number; exp?: number };
    return a === 1 && typeof exp === 'number' && exp > now;
  } catch {
    return false;
  }
}

/** Kaba kuvvet koruması: bir IP'den 15 dakikada en fazla 5 hatalı deneme. */
export class LoginLimiter {
  private readonly fails = new Map<string, number[]>();
  constructor(
    private readonly max = 5,
    private readonly windowMs = 15 * 60 * 1000,
  ) {}

  private recent(key: string, now: number) {
    const list = (this.fails.get(key) ?? []).filter(
      (t) => now - t < this.windowMs,
    );
    if (list.length) this.fails.set(key, list);
    else this.fails.delete(key);
    return list;
  }

  /** Engelliyse kalan dakika, değilse 0 */
  blockedMinutes(key: string, now = Date.now()): number {
    const list = this.recent(key, now);
    if (list.length < this.max) return 0;
    return Math.ceil((list[0]! + this.windowMs - now) / 60000);
  }

  fail(key: string, now = Date.now()) {
    this.fails.set(key, [...this.recent(key, now), now]);
  }

  reset(key: string) {
    this.fails.delete(key);
  }
}
