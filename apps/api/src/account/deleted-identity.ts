import { createHmac } from 'node:crypto';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

/**
 * Silinen hesapların telefon / e-posta izi (KVKK: düz değer değil, özet).
 *
 * Özet gizli anahtarlıdır (HMAC-SHA256): veritabanı sızsa bile telefon
 * numaraları deneme yoluyla geri bulunamaz. Anahtar IDENTITY_HASH_SECRET
 * ortam değişkeninden okunur; değişirse eski kayıtlar eşleşmez, bu yüzden
 * bir kez verildikten sonra değiştirilmemeli.
 */
const FALLBACK_SECRET = 'uff-deleted-identity-v1';

export type IdentityKind = 'phone' | 'email';

function normalize(kind: IdentityKind, value: string) {
  const v = value.trim();
  return kind === 'email' ? v.toLocaleLowerCase('en-US') : v.replace(/\D/g, '');
}

export function identityHash(kind: IdentityKind, value: string): string {
  const secret = process.env.IDENTITY_HASH_SECRET || FALLBACK_SECRET;
  return createHmac('sha256', secret)
    .update(`${kind}:${normalize(kind, value)}`)
    .digest('hex');
}

function entries(ids: { phone?: string | null; email?: string | null }) {
  const out: { kind: IdentityKind; hash: string }[] = [];
  if (ids.phone && !ids.phone.startsWith('silindi-'))
    out.push({ kind: 'phone', hash: identityHash('phone', ids.phone) });
  if (ids.email) out.push({ kind: 'email', hash: identityHash('email', ids.email) });
  return out;
}

type Db = PrismaClient | Prisma.TransactionClient;

/** Hesap silinirken telefon / e-posta özetini saklar */
export function rememberDeletedIdentity(
  db: Db,
  ids: { phone?: string | null; email?: string | null },
) {
  return db.deletedIdentity.createMany({ data: entries(ids), skipDuplicates: true });
}

/** Bu telefon ya da e-posta daha önce silinmiş bir hesapta mıydı? */
export async function wasDeletedBefore(
  db: Db,
  ids: { phone?: string | null; email?: string | null },
): Promise<boolean> {
  const list = entries(ids);
  if (!list.length) return false;
  return (await db.deletedIdentity.count({ where: { OR: list } })) > 0;
}
