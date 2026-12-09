import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import type { Request } from 'express';

/** Panel fotoğrafı küçültüp gönderir; bu sınır yalnızca güvenlik içindir. */
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export const IMAGE_URL_PREFIX = '/api/images/';

export const imageUrlOf = (id: string) => `${IMAGE_URL_PREFIX}${id}`;

/** "/api/images/<id>" biçimindeki adresten id; başka adres ise null */
export function imageIdOf(url: string | null | undefined): string | null {
  if (!url?.startsWith(IMAGE_URL_PREFIX)) return null;
  const id = url.slice(IMAGE_URL_PREFIX.length);
  return /^[a-zA-Z0-9_-]{1,64}$/.test(id) ? id : null;
}

/** Dosyanın ilk baytlarından türünü bulur (JPEG, PNG, WebP). */
export function detectImageType(data: Uint8Array): string | null {
  if (data.length < 12) return null;
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff)
    return 'image/jpeg';
  if (
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47
  )
    return 'image/png';
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...data.subarray(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * İstek gövdesini (Content-Type: image/jpeg vb.) ham bayt olarak okur.
 * JSON ayrıştırıcısı image/* gövdelerine dokunmadığı için akış hâlâ okunmamıştır.
 */
export async function readImageBody(
  req: Request,
): Promise<{ data: Buffer; mimeType: string }> {
  const declared = String(req.headers['content-type'] ?? '');
  if (!declared.startsWith('image/'))
    throw new BadRequestException(
      'Fotoğraf dosyası gönderilmeli (JPEG, PNG ya da WebP)',
    );
  if (Number(req.headers['content-length'] ?? 0) > MAX_IMAGE_BYTES)
    throw new PayloadTooLargeException('Fotoğraf en fazla 3 MB olabilir');

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_IMAGE_BYTES)
      throw new PayloadTooLargeException('Fotoğraf en fazla 3 MB olabilir');
    chunks.push(chunk);
  }
  const data = Buffer.concat(chunks);
  const mimeType = detectImageType(data);
  if (!mimeType)
    throw new BadRequestException(
      'Bu dosya bir fotoğraf değil ya da biçimi desteklenmiyor (JPEG, PNG, WebP)',
    );
  return { data, mimeType };
}
