import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { platformOf } from '@uff/shared';

/**
 * Restoranın kendi mağaza sayfasını tek istekle indirir. Toplu tarama yok:
 * yalnızca izin verilen platform adresleri, aynı anda tek istek ve iki
 * indirme arasında en az MIN_GAP_MS beklenir.
 */

const MIN_GAP_MS = 15_000;
const TIMEOUT_MS = 20_000;
const MAX_HTML_BYTES = 20 * 1024 * 1024;

export const BLOCKED_HELP =
  'Site, sunucumuzdan gelen isteği engelledi. Sayfayı kendi tarayıcınızda açın, menü tamamen yüklenince Ctrl+S (Mac: Cmd+S) ile kaydedin ve "Kaydedilmiş sayfa" sekmesinden HTML dosyasını yükleyin. Olmazsa sayfada Ctrl+A, Ctrl+C yapıp "Sayfa metni" sekmesine yapıştırın.';

let lastFetchAt = 0;
let busy = false;

/** Adresi doğrular: https, desteklenen platform, restoran sayfası. */
export function checkStoreUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new BadRequestException(
      'Geçerli bir sayfa adresi yapıştırın (https://… ile başlayan).',
    );
  }
  if (url.protocol !== 'https:')
    throw new BadRequestException('Adres https:// ile başlamalı.');
  if (platformOf(url.href) === 'other')
    throw new BadRequestException(
      'Şimdilik yalnızca Yemeksepeti, Uber Eats ve Trendyol Go restoran sayfaları destekleniyor. Diğer siteler için "Kaydedilmiş sayfa" ya da "Sayfa metni" sekmesini kullanın.',
    );
  if (url.pathname.length < 3)
    throw new BadRequestException(
      'Ana sayfa değil, restoranın kendi sayfasının adresini yapıştırın.',
    );
  url.hash = '';
  return url;
}

export async function fetchStorePage(url: URL): Promise<string> {
  if (busy)
    throw new HttpException(
      'Başka bir sayfa şu an indiriliyor, birkaç saniye sonra tekrar deneyin.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  const wait = lastFetchAt + MIN_GAP_MS - Date.now();
  if (wait > 0)
    throw new HttpException(
      `Platformları yormamak için iki indirme arasında biraz bekliyoruz. ${Math.ceil(wait / 1000)} saniye sonra tekrar deneyin.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  busy = true;
  lastFetchAt = Date.now();
  try {
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'tr-TR,tr;q=0.9',
          'User-Agent':
            'Mozilla/5.0 (compatible; UFF-MenuImport/1.0; restoran izniyle tek seferlik menu aktarimi)',
        },
      });
    } catch {
      throw new BadGatewayException(`Sayfaya ulaşılamadı. ${BLOCKED_HELP}`);
    }
    if (platformOf(res.url || url.href) === 'other')
      throw new BadGatewayException(
        `Sayfa başka bir siteye yönlendirdi. ${BLOCKED_HELP}`,
      );
    if (res.status === 403 || res.status === 429 || res.status === 503)
      throw new BadGatewayException(BLOCKED_HELP);
    if (res.status === 404)
      throw new BadRequestException(
        'Bu adreste sayfa bulunamadı. Adresi kontrol edin.',
      );
    if (!res.ok)
      throw new BadGatewayException(
        `Sayfa açılamadı (kod ${res.status}). ${BLOCKED_HELP}`,
      );
    const len = Number(res.headers.get('content-length') ?? 0);
    if (len > MAX_HTML_BYTES) throw new BadGatewayException('Sayfa çok büyük.');
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_HTML_BYTES)
      throw new BadGatewayException('Sayfa çok büyük.');
    return new TextDecoder('utf-8').decode(buf);
  } finally {
    busy = false;
  }
}

/** Test için bekleme süresini sıfırlar */
export function resetFetchLimiter() {
  lastFetchAt = 0;
  busy = false;
}
