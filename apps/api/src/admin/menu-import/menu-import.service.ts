import Anthropic from '@anthropic-ai/sdk';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  MenuImportCommitRequest,
  MenuImportDraft,
  MenuImportDraftCategory,
  MenuImportRecord,
  MenuImportSource,
} from '@uff/shared';
import { z } from 'zod';
import { detectImageType, MAX_IMAGE_BYTES } from '../../images/images.js';
import { ImagesService } from '../../images/images.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { BLOCKED_HELP, checkStoreUrl, fetchStorePage } from './fetch.js';
import {
  draftItemCount,
  looksBlocked,
  normalizeCategories,
  parseMenuHtml,
  platformOf,
  visibleText,
} from '@uff/shared';

/** Sayfa metninden menü çıkaran model; MENU_IMPORT_MODEL ile değiştirilebilir. */
const DEFAULT_MODEL = 'claude-sonnet-5-5';
const MAX_AI_TEXT = 120_000;

/** Fotoğraf indirilebilecek adresler (platformların fotoğraf sunucuları) */
const IMAGE_HOSTS = [
  'deliveryhero.io',
  'dhmedia.io',
  'yemeksepeti.com',
  'uber.com',
  'ubereats.com',
  'cloudfront.net',
  'trendyol.com',
  'tgoyemek.com',
  'dsmcdn.com',
];
const IMAGE_GAP_MS = 300;

const fold = (s: string) => s.trim().toLocaleLowerCase('tr-TR');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function imageUrlAllowed(raw: string, cover = false): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (!IMAGE_HOSTS.some((d) => host === d || host.endsWith(`.${d}`)))
      return null;
    // Delivery Hero fotoğrafları boyut parametresiyle küçültülebilir
    if (/deliveryhero\.io$|dhmedia\.io$/.test(host) && !u.search)
      u.search = cover ? '?width=1600' : '?width=800&height=600';
    return u;
  } catch {
    return null;
  }
}

const itemSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Ürün adı boş olamaz')
    .max(80, 'Ürün adı en fazla 80 karakter'),
  description: z.string().trim().max(300).nullable().optional(),
  price: z.number().int().positive('Fiyat 0’dan büyük olmalı').max(10_000_000),
  imageUrl: z.string().max(2000).nullable().optional(),
  variant: z.string().max(80).nullable().optional(),
});
const hoursSchema = z
  .array(
    z
      .object({
        open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      })
      .nullable(),
  )
  .length(7);

export const commitSchema = z.object({
  source: z.enum(['url', 'html', 'text']),
  platform: z.enum(['yemeksepeti', 'ubereats', 'trendyol', 'other']),
  sourceUrl: z.string().max(2000).nullable(),
  mode: z.enum(['append', 'replace']),
  downloadImages: z.boolean(),
  openingHours: hoursSchema.nullable(),
  coverImageUrl: z.string().max(2000).nullable().optional(),
  categories: z
    .array(
      z.object({
        name: z
          .string()
          .trim()
          .min(1, 'Kategori adı boş olamaz')
          .max(50, 'Kategori adı en fazla 50 karakter'),
        items: z.array(itemSchema).max(600),
      }),
    )
    .min(1, 'Aktarılacak ürün yok')
    .max(100),
  consent: z.object({
    givenBy: z
      .string({ error: 'İzni veren kişiyi yazın' })
      .trim()
      .min(3, 'İzni veren kişiyi yazın (ad soyad, görevi)')
      .max(120),
    method: z.enum(['sozlesme', 'yazili', 'eposta', 'whatsapp', 'sozlu'], {
      error: 'İznin nasıl alındığını seçin',
    }),
    givenAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'İzin tarihini seçin'),
    note: z.string().trim().max(500).nullable().optional(),
  }),
});

export const textSchema = z.object({
  text: z
    .string()
    .trim()
    .min(20, 'Sayfa metnini yapıştırın')
    .max(400_000, 'Metin çok uzun'),
  sourceUrl: z.string().max(2000).nullable().optional(),
});
export const urlSchema = z.object({
  url: z.string().min(8, 'Sayfa adresini yapıştırın').max(2000),
});

const aiItems = z.object({
  categories: z
    .array(
      z.object({
        name: z.string(),
        items: z.array(
          z.object({
            name: z.string(),
            price_tl: z.number().nullable().optional(),
            description: z.string().nullable().optional(),
            variant: z.string().nullable().optional(),
          }),
        ),
      }),
    )
    .max(100),
});

const recordSelect = {
  id: true,
  createdAt: true,
  source: true,
  platform: true,
  sourceUrl: true,
  mode: true,
  consentBy: true,
  consentMethod: true,
  consentAt: true,
  consentNote: true,
  categoryCount: true,
  itemCount: true,
  skippedCount: true,
  imageStatus: true,
  imageCount: true,
  imageFailed: true,
} as const;

type RecordRow = {
  [K in keyof typeof recordSelect]: K extends 'createdAt' | 'consentAt'
    ? Date
    : unknown;
};

const toRecord = (r: RecordRow): MenuImportRecord =>
  ({
    ...r,
    createdAt: (r.createdAt as Date).toISOString(),
    consentAt: (r.consentAt as Date).toISOString().slice(0, 10),
  }) as MenuImportRecord;

/**
 * Yönetim panelinden menü içe aktarma: taslak çıkarma (kaydetmeden) ve
 * onaylanan taslağı restoranın menüsüne yazma.
 */
@Injectable()
export class MenuImportService {
  private readonly logger = new Logger(MenuImportService.name);
  private readonly client: Anthropic | null;
  private readonly model = process.env.MENU_IMPORT_MODEL || DEFAULT_MODEL;

  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImagesService,
  ) {
    this.client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
  }

  aiEnabled() {
    return !!this.client;
  }

  private async restaurantOrThrow(id: string) {
    const r = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { id: true, deletedAt: true },
    });
    if (!r) throw new NotFoundException('Restoran bulunamadı');
    if (r.deletedAt) throw new BadRequestException('Bu restoran silinmiş');
    return r;
  }

  async previewUrl(
    restaurantId: string,
    rawUrl: string,
  ): Promise<MenuImportDraft> {
    await this.restaurantOrThrow(restaurantId);
    const url = checkStoreUrl(rawUrl);
    const html = await fetchStorePage(url);
    if (looksBlocked(html)) throw new ServiceUnavailableException(BLOCKED_HELP);
    return this.fromHtml(html, url.href);
  }

  async previewHtml(
    restaurantId: string,
    html: string,
  ): Promise<MenuImportDraft> {
    await this.restaurantOrThrow(restaurantId);
    if (looksBlocked(html))
      throw new BadRequestException(
        'Kaydedilen sayfa "erişim engellendi" sayfası. Sayfayı tarayıcıda normal açıp menü göründükten sonra kaydedin.',
      );
    return this.fromHtml(html, null);
  }

  async previewText(
    restaurantId: string,
    text: string,
    sourceUrl: string | null,
  ): Promise<MenuImportDraft> {
    await this.restaurantOrThrow(restaurantId);
    const { categories, warnings } = await this.aiExtract(text);
    return {
      platform: platformOf(sourceUrl),
      method: 'ai',
      sourceUrl: sourceUrl || null,
      restaurantName: null,
      openingHours: null,
      coverImageUrl: null,
      categories,
      warnings: [
        'Menü yapay zekâyla metinden okundu: ürün adlarını ve fiyatları tek tek kontrol edin. Fotoğraflar metinden alınamaz.',
        ...warnings,
      ],
    };
  }

  private async fromHtml(
    html: string,
    sourceUrl: string | null,
  ): Promise<MenuImportDraft> {
    const draft = parseMenuHtml(html, sourceUrl);
    if (draftItemCount(draft)) return draft;
    if (!this.client)
      throw new BadRequestException(
        'Bu sayfada menü bulunamadı. Sayfanın menü kısmı tamamen yüklendikten sonra kaydettiğinizden emin olun. (Yapay zekâ ile okuma için sunucuya ANTHROPIC_API_KEY eklenmeli.)',
      );
    const { categories, warnings } = await this.aiExtract(visibleText(html));
    return {
      ...draft,
      method: 'ai',
      categories,
      warnings: [
        'Sayfa yapısı tanınmadı, menü yapay zekâyla sayfa metninden okundu: fiyatları tek tek kontrol edin. Fotoğraflar alınamadı.',
        ...warnings,
      ],
    };
  }

  /** Düz metinden (sayfa metni) menü: Claude ile, yapılandırılmış çıktı. */
  private async aiExtract(
    text: string,
  ): Promise<{ categories: MenuImportDraftCategory[]; warnings: string[] }> {
    if (!this.client)
      throw new ServiceUnavailableException(
        'Metinden okuma için yapay zekâ kapalı. Sunucuya ANTHROPIC_API_KEY eklenmeli.',
      );
    const input = text.length > MAX_AI_TEXT ? text.slice(0, MAX_AI_TEXT) : text;
    let message: Anthropic.Message;
    try {
      message = await this.client.messages
        .stream({
          model: this.model,
          max_tokens: 32000,
          system:
            'Bir yemek sipariş sitesindeki restoran sayfasının metnini alıyorsun. Bu metin restoranın kendi menüsüdür ve restoran ÜFF platformuna aktarılmasına izin vermiştir. Görevin: menüdeki kategorileri ve ürünleri çıkarmak. Yalnızca metinde gerçekten yazan ürünleri ve fiyatları al; tahmin etme, uydurma. Fiyatı TL olarak sayı yaz (ör. "185,50 TL" → 185.5). İndirimli ve indirimsiz fiyat birlikte varsa indirimsiz (üstü çizili olmayan normal) fiyatı al. Bir ürünün boy/porsiyon seçenekleri ayrı fiyatlıysa her birini ayrı satır yap ve variant alanına seçenek adını yaz. Fiyatı okunmayan ürünü price_tl boş bırak. Kampanya, yorum, adres, teslimat ücreti gibi menü dışı metinleri alma. Sonucu save_menu aracıyla bir kerede ver.',
          tools: [
            {
              name: 'save_menu',
              description: 'Çıkarılan menüyü kaydeder.',
              input_schema: {
                type: 'object',
                properties: {
                  categories: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        items: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              name: { type: 'string' },
                              price_tl: { type: ['number', 'null'] },
                              description: { type: ['string', 'null'] },
                              variant: { type: ['string', 'null'] },
                            },
                            required: ['name', 'price_tl'],
                          },
                        },
                      },
                      required: ['name', 'items'],
                    },
                  },
                },
                required: ['categories'],
              },
            },
          ],
          tool_choice: { type: 'tool', name: 'save_menu' },
          messages: [
            { role: 'user', content: `Restoran sayfasının metni:\n\n${input}` },
          ],
        })
        .finalMessage();
    } catch (e) {
      this.logger.error(e);
      if (e instanceof Anthropic.AuthenticationError)
        throw new ServiceUnavailableException(
          'Yapay zekâ anahtarı geçersiz. ANTHROPIC_API_KEY değerini kontrol edin.',
        );
      throw new ServiceUnavailableException(
        'Yapay zekâya şu an ulaşılamıyor, biraz sonra tekrar deneyin.',
      );
    }
    const tool = message.content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
    );
    const parsed = aiItems.safeParse(tool?.input);
    if (!parsed.success)
      throw new BadRequestException(
        'Metinden menü okunamadı. Menü kısmını kopyaladığınızdan emin olun.',
      );
    const warnings: string[] = [];
    let noPrice = 0;
    const categories = normalizeCategories(
      parsed.data.categories.map((c) => ({
        name: c.name,
        items: c.items.flatMap((i) => {
          const price =
            i.price_tl && i.price_tl > 0 ? Math.round(i.price_tl * 100) : null;
          const name = i.name.trim();
          if (!price || !name) {
            noPrice++;
            return [];
          }
          const variant = i.variant?.trim() || null;
          const full = variant ? `${name} (${variant})` : name;
          return [
            {
              name: full.slice(0, 80),
              description: i.description?.trim().slice(0, 300) || null,
              price,
              imageUrl: null,
              variant,
            },
          ];
        }),
      })),
      warnings,
    );
    if (!categories.length)
      throw new BadRequestException('Metinde fiyatlı ürün bulunamadı.');
    if (noPrice) warnings.push(`${noPrice} ürünün fiyatı okunamadı, alınmadı.`);
    return { categories, warnings };
  }

  // -------------------------------------------------------------------------

  async commit(
    restaurantId: string,
    input: MenuImportCommitRequest,
  ): Promise<MenuImportRecord> {
    await this.restaurantOrThrow(restaurantId);
    const consentAt = new Date(`${input.consent.givenAt}T12:00:00+03:00`);
    if (
      Number.isNaN(consentAt.getTime()) ||
      consentAt.getTime() > Date.now() + 86_400_000
    )
      throw new BadRequestException('İzin tarihi geçersiz');
    const totalItems = input.categories.reduce((n, c) => n + c.items.length, 0);
    if (!totalItems) throw new BadRequestException('Aktarılacak ürün yok');

    // itemId null: restoranın kapak fotoğrafı
    const pendingImages: { itemId: string | null; url: string }[] = [];
    const cover = input.coverImageUrl
      ? imageUrlAllowed(input.coverImageUrl, true)
      : null;
    if (cover) pendingImages.push({ itemId: null, url: cover.href });
    const record = await this.prisma.$transaction(
      async (tx) => {
        if (input.mode === 'replace') {
          await tx.menuItem.updateMany({
            where: { restaurantId, archivedAt: null },
            data: { archivedAt: new Date(), available: false },
          });
          await tx.menuCategory.deleteMany({ where: { restaurantId } });
        }
        const [existingCats, existingItems] = await Promise.all([
          tx.menuCategory.findMany({
            where: { restaurantId },
            select: { id: true, name: true, sortOrder: true },
          }),
          tx.menuItem.findMany({
            where: { restaurantId, archivedAt: null },
            select: { name: true, categoryId: true },
          }),
        ]);
        const catByName = new Map(
          existingCats.map((c) => [fold(c.name), c.id]),
        );
        const taken = new Set(
          existingItems.map((i) => `${i.categoryId ?? ''}|${fold(i.name)}`),
        );
        let nextCatOrder =
          Math.max(-1, ...existingCats.map((c) => c.sortOrder)) + 1;
        let created = 0;
        let skipped = 0;
        let categoriesUsed = 0;
        for (const c of input.categories) {
          if (!c.items.length) continue;
          let categoryId = catByName.get(fold(c.name));
          if (!categoryId) {
            categoryId = (
              await tx.menuCategory.create({
                data: {
                  restaurantId,
                  name: c.name.trim(),
                  sortOrder: nextCatOrder++,
                },
                select: { id: true },
              })
            ).id;
            catByName.set(fold(c.name), categoryId);
          }
          categoriesUsed++;
          let sortOrder = 0;
          for (const item of c.items) {
            const key = `${categoryId}|${fold(item.name)}`;
            if (taken.has(key)) {
              skipped++;
              continue;
            }
            taken.add(key);
            const row = await tx.menuItem.create({
              data: {
                restaurantId,
                categoryId,
                name: item.name.trim(),
                description: item.description?.trim() || null,
                price: item.price,
                sortOrder: sortOrder++,
              },
              select: { id: true },
            });
            created++;
            const img =
              input.downloadImages && item.imageUrl
                ? imageUrlAllowed(item.imageUrl)
                : null;
            if (img) pendingImages.push({ itemId: row.id, url: img.href });
          }
        }
        if (input.openingHours)
          await tx.restaurant.update({
            where: { id: restaurantId },
            data: { openingHours: input.openingHours as unknown as object },
          });
        return tx.menuImport.create({
          data: {
            restaurantId,
            source: input.source,
            platform: input.platform,
            sourceUrl: input.sourceUrl,
            mode: input.mode,
            consentBy: input.consent.givenBy.trim(),
            consentMethod: input.consent.method,
            consentAt,
            consentNote: input.consent.note?.trim() || null,
            categoryCount: categoriesUsed,
            itemCount: created,
            skippedCount: skipped,
            imageStatus: pendingImages.length ? 'pending' : 'none',
          },
          select: recordSelect,
        });
      },
      { timeout: 60_000 },
    );

    if (pendingImages.length)
      void this.downloadImages(restaurantId, record.id, pendingImages).catch(
        (e) => this.logger.error(e),
      );
    return toRecord(record as RecordRow);
  }

  /** Fotoğrafları sırayla, aralıklı indirir (arka planda). */
  async downloadImages(
    restaurantId: string,
    importId: string,
    list: { itemId: string | null; url: string }[],
  ) {
    let ok = 0;
    let failed = 0;
    for (const { itemId, url } of list) {
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(15_000),
          headers: { Accept: 'image/jpeg,image/png,image/webp' },
        });
        const len = Number(res.headers.get('content-length') ?? 0);
        if (!res.ok || len > MAX_IMAGE_BYTES)
          throw new Error(`HTTP ${res.status}`);
        const data = Buffer.from(await res.arrayBuffer());
        const mime = detectImageType(data);
        if (!mime || data.length > MAX_IMAGE_BYTES)
          throw new Error('Desteklenmeyen fotoğraf');
        const saved = await this.images.save(restaurantId, data, mime);
        if (itemId)
          await this.prisma.menuItem.update({
            where: { id: itemId },
            data: { imageUrl: saved },
          });
        else
          await this.prisma.restaurant.update({
            where: { id: restaurantId },
            data: { imageUrl: saved },
          });
        ok++;
      } catch {
        failed++;
      }
      if (ok + failed === list.length || (ok + failed) % 10 === 0)
        await this.prisma.menuImport.update({
          where: { id: importId },
          data: {
            imageCount: ok,
            imageFailed: failed,
            imageStatus:
              ok + failed === list.length
                ? ok
                  ? 'done'
                  : 'failed'
                : 'pending',
          },
        });
      await sleep(IMAGE_GAP_MS);
    }
  }

  async history(restaurantId: string): Promise<MenuImportRecord[]> {
    await this.restaurantOrThrow(restaurantId);
    const rows = await this.prisma.menuImport.findMany({
      where: { restaurantId },
      select: recordSelect,
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return rows.map((r) => toRecord(r as RecordRow));
  }
}

export type { MenuImportSource };
