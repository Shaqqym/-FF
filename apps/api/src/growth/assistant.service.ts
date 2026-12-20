import Anthropic from '@anthropic-ai/sdk';
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  addDays,
  formatTRY,
  periodRange,
  trDateKey,
  trHour,
  type AssistantRequest,
  type AssistantResponse,
  type AssistantStatus,
} from '@uff/shared';
import { z } from 'zod';
import { VISIBLE_ORDER } from '../orders/visibility.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MenuService } from '../restaurants/menu.service.js';
import { SUSPENDED_MESSAGE } from '../restaurants/restaurants.service.js';

/** Restoran asistanının kullandığı model; ASSISTANT_MODEL ile değiştirilebilir. */
const DEFAULT_MODEL = 'claude-opus-5-5';
const MAX_TOOL_ROUNDS = 10;

const PERIODS = [
  'today',
  'yesterday',
  'last_7_days',
  'this_week',
  'this_month',
  'last_30_days',
  'all_time',
] as const;
type Period = (typeof PERIODS)[number];

const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'get_menu',
    description:
      'Restoranın güncel menüsünü getirir: kategoriler ve ürünler (id, ad, kategori, fiyat TL, satışta mı, açıklama). Ürün eklemeden, kapatmadan ya da fiyat değiştirmeden önce ürün id’lerini bulmak için kullan.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'add_menu_items',
    description:
      'Menüye yeni ürünler ekler. Kategori adı verilir; o adla kategori yoksa oluşturulur. Fiyat TL cinsinden (ör. 185.5). Menü metninden ya da fotoğrafından okunan ürünleri topluca eklemek için kullan. Aynı adlı ürün zaten varsa ekleme.',
    input_schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          maxItems: 150,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Ürün adı' },
              price_tl: { type: 'number', description: 'Fiyat, TL' },
              category: { type: 'string', description: 'Kategori adı, ör. Kebaplar' },
              description: { type: 'string', description: 'Kısa açıklama (isteğe bağlı)' },
            },
            required: ['name', 'price_tl', 'category'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'update_menu_items',
    description:
      'Var olan ürünleri günceller: satışa kapatma/açma (available), fiyat (price_tl), ad ya da açıklama. "Stok bitti, şunu kapat" gibi komutlar için available=false kullan. Ürün id’lerini get_menu ile bul.',
    input_schema: {
      type: 'object',
      properties: {
        updates: {
          type: 'array',
          maxItems: 150,
          items: {
            type: 'object',
            properties: {
              item_id: { type: 'string' },
              available: { type: 'boolean' },
              price_tl: { type: 'number' },
              name: { type: 'string' },
              description: { type: 'string' },
            },
            required: ['item_id'],
          },
        },
      },
      required: ['updates'],
    },
  },
  {
    name: 'sales_report',
    description:
      'Teslim edilen siparişlerden satış raporu: sipariş sayısı, ciro, ortalama sepet, en çok satan ürünler (adet ve ciro), en yoğun saatler, iptal/ret sayısı. "En çok hangi ürün satıyor", "bu hafta ne kadar kazandık" gibi sorular için kullan.',
    input_schema: {
      type: 'object',
      properties: {
        period: {
          type: 'string',
          enum: [...PERIODS],
          description: 'Dönem (Türkiye saatiyle)',
        },
      },
      required: ['period'],
    },
  },
  {
    name: 'reviews_summary',
    description:
      'Müşteri puanları ve son yorumlar: ortalama restoran ve sipariş puanı, son 20 yorum.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'update_restaurant_status',
    description:
      'Restoranı siparişe açar/kapatır (is_open) ya da yoğun moda alır (busy_extra_minutes: teslimat süresine eklenecek dakika, 0 = normal).',
    input_schema: {
      type: 'object',
      properties: {
        is_open: { type: 'boolean' },
        busy_extra_minutes: { type: 'integer', minimum: 0, maximum: 90 },
      },
    },
  },
];

const addSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        price_tl: z.number().positive().max(100_000),
        category: z.string().trim().min(1).max(50),
        description: z.string().trim().max(300).optional(),
      }),
    )
    .min(1)
    .max(150),
});
const updateSchema = z.object({
  updates: z
    .array(
      z.object({
        item_id: z.string().min(1),
        available: z.boolean().optional(),
        price_tl: z.number().positive().max(100_000).optional(),
        name: z.string().trim().min(1).max(80).optional(),
        description: z.string().trim().max(300).optional(),
      }),
    )
    .min(1)
    .max(150),
});
const reportSchema = z.object({ period: z.enum(PERIODS) });
const statusSchema = z.object({
  is_open: z.boolean().optional(),
  busy_extra_minutes: z.number().int().min(0).max(90).optional(),
});

const fold = (s: string) => s.trim().toLocaleLowerCase('tr-TR');
const TL = (n: number) => Math.round(n * 100);

interface ToolOutcome {
  result: unknown;
  action?: string;
  menuChanged?: boolean;
}

/**
 * Restoran paneli yapay zeka asistanı (Claude). Menüye toplu ürün ekler,
 * ürün kapatır/açar, satış ve yorum sorularını yanıtlar. Her istek
 * yalnızca oturumdaki restoranın verisine erişir.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly client: Anthropic | null;
  private readonly model = process.env.ASSISTANT_MODEL || DEFAULT_MODEL;

  constructor(
    private readonly prisma: PrismaService,
    private readonly menu: MenuService,
  ) {
    this.client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
  }

  status(): AssistantStatus {
    return { enabled: !!this.client, model: this.client ? this.model : null };
  }

  async chat(
    restaurantId: string,
    input: AssistantRequest,
  ): Promise<AssistantResponse> {
    if (!this.client)
      throw new ServiceUnavailableException(
        'Yapay zeka asistanı henüz açılmadı. Sunucuya ANTHROPIC_API_KEY eklenmeli.',
      );
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { name: true, cuisines: true },
    });
    if (!restaurant) throw new BadRequestException('Restoran bulunamadı');

    // Geçmiş yalnızca düz metin olarak gelir; son mesaj kullanıcının olmalı
    const history = input.messages.filter((m) => m.content.trim());
    const last = history[history.length - 1];
    if (!last || last.role !== 'user')
      throw new BadRequestException('Mesaj yazın');
    const messages: Anthropic.Beta.BetaMessageParam[] = history.map((m, i) =>
      i === history.length - 1 && input.image
        ? {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: input.image.mediaType,
                  data: input.image.data,
                },
              },
              { type: 'text', text: m.content },
            ],
          }
        : { role: m.role, content: m.content },
    );

    const system = [
      `Sen ÜFF yemek sipariş platformunda "${restaurant.name}" restoranının panel asistanısın${
        restaurant.cuisines.length ? ` (mutfak: ${restaurant.cuisines.join(', ')})` : ''
      }. Restoran sahibiyle Türkçe, kısa ve sade konuş; teknik terim kullanma.`,
      'Araçlarla menüyü okuyabilir, ürün ekleyebilir, ürünleri satışa kapatıp açabilir, fiyat değiştirebilir, satış ve yorum verilerine bakabilirsin. Sayıları ve ürün adlarını yalnızca araçlardan gelen veriden söyle, tahmin etme.',
      'Kullanıcı menü metni ya da fotoğrafı verip ürünleri eklemeni isterse: önce get_menu ile mevcut menüye bak, aynı ürünü tekrar ekleme, sonra add_menu_items ile hepsini tek seferde ekle. Fiyatı okunamayan ürünü ekleme, sonunda hangilerini atladığını söyle.',
      '"X bitti / X’i kapat" gibi komutlarda get_menu ile ürünü bul ve update_menu_items ile available=false yap. Birden fazla ürün eşleşirse ya da hiçbiri eşleşmezse sor.',
      'İşlem bittikten sonra ne yaptığını bir iki cümleyle özetle. Para tutarlarını "185,50 TL" biçiminde yaz.',
    ].join('\n\n');

    const actions: string[] = [];
    let menuChanged = false;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      let response: Anthropic.Beta.BetaMessage;
      try {
        response = await this.client.beta.messages.create({
          model: this.model,
          max_tokens: 16000,
          system,
          tools: TOOLS,
          messages,
          output_config: { effort: 'medium' },
          // Güvenlik sınıflandırıcısı reddederse uygun modelle otomatik devam et
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        });
      } catch (e) {
        this.logger.error(e);
        if (e instanceof Anthropic.AuthenticationError)
          throw new ServiceUnavailableException(
            'Yapay zeka anahtarı geçersiz. ANTHROPIC_API_KEY değerini kontrol edin.',
          );
        if (e instanceof Anthropic.RateLimitError)
          throw new ServiceUnavailableException(
            'Asistan şu an çok yoğun, birazdan tekrar deneyin.',
          );
        if (e instanceof Anthropic.BadRequestError)
          throw new BadRequestException(
            'Asistan bu isteği işleyemedi. Fotoğrafı küçültüp ya da mesajı kısaltıp tekrar deneyin.',
          );
        throw new ServiceUnavailableException(
          'Asistana şu an ulaşılamıyor, biraz sonra tekrar deneyin.',
        );
      }

      if (response.stop_reason === 'refusal')
        return {
          reply: 'Bu isteğe yardımcı olamıyorum. Menü, satış ya da yorumlarla ilgili başka bir şey sorabilirsin.',
          actions,
          menuChanged,
        };

      const toolUses = response.content.filter(
        (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use',
      );
      if (response.stop_reason !== 'tool_use' || !toolUses.length) {
        const text = response.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();
        const cut = response.stop_reason === 'max_tokens';
        return {
          reply:
            (text || 'Tamamdır.') +
            (cut ? '\n\n(Yanıt çok uzun olduğu için kesildi.)' : ''),
          actions,
          menuChanged,
        };
      }

      messages.push({ role: 'assistant', content: response.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const tool of toolUses) {
        try {
          const outcome = await this.runTool(restaurantId, tool.name, tool.input);
          if (outcome.action) actions.push(outcome.action);
          if (outcome.menuChanged) menuChanged = true;
          results.push({
            type: 'tool_result',
            tool_use_id: tool.id,
            content: JSON.stringify(outcome.result),
          });
        } catch (e) {
          results.push({
            type: 'tool_result',
            tool_use_id: tool.id,
            is_error: true,
            content:
              e instanceof z.ZodError
                ? `Geçersiz girdi: ${e.issues[0]?.message ?? ''}`
                : (e as Error).message,
          });
        }
      }
      messages.push({ role: 'user', content: results });
    }
    return {
      reply: 'İşlem çok uzadı, isteği daha küçük parçalara bölüp tekrar dener misin?',
      actions,
      menuChanged,
    };
  }

  private async runTool(
    restaurantId: string,
    name: string,
    raw: unknown,
  ): Promise<ToolOutcome> {
    switch (name) {
      case 'get_menu':
        return { result: await this.menuForModel(restaurantId) };
      case 'add_menu_items':
        return this.addItems(restaurantId, addSchema.parse(raw));
      case 'update_menu_items':
        return this.updateItems(restaurantId, updateSchema.parse(raw));
      case 'sales_report':
        return { result: await this.salesReport(restaurantId, reportSchema.parse(raw).period) };
      case 'reviews_summary':
        return { result: await this.reviewsSummary(restaurantId) };
      case 'update_restaurant_status':
        return this.updateStatus(restaurantId, statusSchema.parse(raw));
      default:
        throw new Error(`Bilinmeyen araç: ${name}`);
    }
  }

  private async menuForModel(restaurantId: string) {
    const menu = await this.menu.getMenu(restaurantId);
    const catName = new Map(menu.categories.map((c) => [c.id, c.name]));
    return {
      categories: menu.categories.map((c) => c.name),
      items: menu.items.map((i) => ({
        id: i.id,
        name: i.name,
        category: i.categoryId ? catName.get(i.categoryId) : 'Kategorisiz',
        price_tl: i.price / 100,
        available: i.available,
        description: i.description,
      })),
    };
  }

  private async addItems(
    restaurantId: string,
    input: z.infer<typeof addSchema>,
  ): Promise<ToolOutcome> {
    const menu = await this.menu.getMenu(restaurantId);
    const categories = new Map(menu.categories.map((c) => [fold(c.name), c.id]));
    const existing = new Set(menu.items.map((i) => fold(i.name)));
    const added: string[] = [];
    const skipped: string[] = [];
    let newCategories = 0;
    for (const item of input.items) {
      if (existing.has(fold(item.name))) {
        skipped.push(`${item.name} (zaten menüde)`);
        continue;
      }
      let categoryId = categories.get(fold(item.category));
      if (!categoryId) {
        categoryId = (await this.menu.createCategory(restaurantId, { name: item.category })).id;
        categories.set(fold(item.category), categoryId);
        newCategories++;
      }
      await this.menu.createItem(restaurantId, {
        name: item.name,
        price: TL(item.price_tl),
        categoryId,
        description: item.description || null,
      });
      existing.add(fold(item.name));
      added.push(`${item.name} (${formatTRY(TL(item.price_tl))})`);
    }
    return {
      result: { added, skipped, newCategories },
      action: added.length
        ? `${added.length} ürün eklendi${newCategories ? `, ${newCategories} yeni kategori` : ''}`
        : undefined,
      menuChanged: added.length > 0,
    };
  }

  private async updateItems(
    restaurantId: string,
    input: z.infer<typeof updateSchema>,
  ): Promise<ToolOutcome> {
    const done: string[] = [];
    const failed: string[] = [];
    let closed = 0;
    let opened = 0;
    let other = 0;
    for (const u of input.updates) {
      try {
        const item = await this.menu.updateItem(restaurantId, u.item_id, {
          ...(u.available !== undefined ? { available: u.available } : {}),
          ...(u.price_tl !== undefined ? { price: TL(u.price_tl) } : {}),
          ...(u.name ? { name: u.name } : {}),
          ...(u.description !== undefined ? { description: u.description || null } : {}),
        });
        if (u.available === false) closed++;
        else if (u.available === true) opened++;
        else other++;
        done.push(`${item.name}: ${item.available ? 'satışta' : 'kapalı'}, ${formatTRY(item.price)}`);
      } catch (e) {
        failed.push(`${u.item_id}: ${(e as Error).message}`);
      }
    }
    const parts = [
      closed && `${closed} ürün satışa kapatıldı`,
      opened && `${opened} ürün satışa açıldı`,
      other && `${other} ürün güncellendi`,
    ].filter(Boolean);
    return {
      result: { updated: done, failed },
      action: parts.length ? parts.join(', ') : undefined,
      menuChanged: done.length > 0,
    };
  }

  private range(period: Period): { start: Date; end: Date; label: string } {
    const today = trDateKey();
    const day = (key: string) => periodRange('day', key);
    switch (period) {
      case 'today':
        return { ...day(today), label: 'bugün' };
      case 'yesterday':
        return { ...day(addDays(today, -1)), label: 'dün' };
      case 'last_7_days':
        return { start: day(addDays(today, -6)).start, end: day(today).end, label: 'son 7 gün' };
      case 'last_30_days':
        return { start: day(addDays(today, -29)).start, end: day(today).end, label: 'son 30 gün' };
      case 'this_week':
        return { ...periodRange('week', today), label: 'bu hafta' };
      case 'this_month':
        return { ...periodRange('month', today), label: 'bu ay' };
      case 'all_time':
        return { start: new Date(0), end: day(today).end, label: 'tüm zamanlar' };
    }
  }

  private async salesReport(restaurantId: string, period: Period) {
    const { start, end, label } = this.range(period);
    const [orders, closed] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          restaurantId,
          status: 'DELIVERED',
          deliveredAt: { gte: start, lt: end },
        },
        select: {
          total: true,
          pointsDiscount: true,
          platformDiscount: true,
          deliveredAt: true,
          items: { select: { name: true, quantity: true, unitPrice: true } },
        },
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        where: {
          restaurantId,
          ...VISIBLE_ORDER,
          status: { in: ['CANCELLED', 'REJECTED'] },
          updatedAt: { gte: start, lt: end },
        },
        _count: { _all: true },
      }),
    ]);
    const products = new Map<string, { quantity: number; revenue: number }>();
    const hours = new Map<number, number>();
    let revenue = 0;
    for (const o of orders) {
      revenue += o.total + o.pointsDiscount + o.platformDiscount;
      if (o.deliveredAt) {
        const h = trHour(o.deliveredAt);
        hours.set(h, (hours.get(h) ?? 0) + 1);
      }
      for (const i of o.items) {
        const p = products.get(i.name) ?? { quantity: 0, revenue: 0 };
        p.quantity += i.quantity;
        p.revenue += i.quantity * i.unitPrice;
        products.set(i.name, p);
      }
    }
    const ranked = [...products.entries()].map(([name, p]) => ({
      name,
      quantity: p.quantity,
      revenue: formatTRY(p.revenue),
      revenueKurus: p.revenue,
    }));
    return {
      period: label,
      deliveredOrders: orders.length,
      revenue: formatTRY(revenue),
      averageOrder: formatTRY(orders.length ? Math.round(revenue / orders.length) : 0),
      topByQuantity: [...ranked].sort((a, b) => b.quantity - a.quantity).slice(0, 10).map(({ revenueKurus: _r, ...p }) => p),
      topByRevenue: [...ranked].sort((a, b) => b.revenueKurus - a.revenueKurus).slice(0, 10).map(({ revenueKurus: _r, ...p }) => p),
      leastSold: [...ranked].sort((a, b) => a.quantity - b.quantity).slice(0, 5).map(({ revenueKurus: _r, ...p }) => p),
      busiestHours: [...hours.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([h, n]) => ({ hour: `${String(h).padStart(2, '0')}:00`, orders: n })),
      cancelled: closed.find((c) => c.status === 'CANCELLED')?._count._all ?? 0,
      rejected: closed.find((c) => c.status === 'REJECTED')?._count._all ?? 0,
      note: 'Yalnızca teslim edilen siparişler sayıldı. Menüde olup hiç satmayan ürünler listede yok; gerekirse get_menu ile karşılaştır.',
    };
  }

  private async reviewsSummary(restaurantId: string) {
    const [agg, recent] = await Promise.all([
      this.prisma.review.aggregate({
        where: { restaurantId },
        _avg: { restaurantRating: true, orderRating: true },
        _count: { _all: true },
      }),
      this.prisma.review.findMany({
        where: { restaurantId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          restaurantRating: true,
          orderRating: true,
          comment: true,
          reply: true,
          createdAt: true,
        },
      }),
    ]);
    return {
      count: agg._count._all,
      restaurantAverage: agg._avg.restaurantRating,
      orderAverage: agg._avg.orderRating,
      recent: recent.map((r) => ({
        ...r,
        createdAt: trDateKey(r.createdAt),
        replied: !!r.reply,
      })),
    };
  }

  private async updateStatus(
    restaurantId: string,
    input: z.infer<typeof statusSchema>,
  ): Promise<ToolOutcome> {
    const data = {
      ...(input.is_open !== undefined ? { isOpen: input.is_open } : {}),
      ...(input.busy_extra_minutes !== undefined
        ? { busyExtraMinutes: input.busy_extra_minutes }
        : {}),
    };
    if (!Object.keys(data).length) return { result: { changed: false } };
    if (input.is_open) {
      const current = await this.prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: { suspendedAt: true },
      });
      if (current?.suspendedAt)
        return { result: { changed: false, error: SUSPENDED_MESSAGE } };
    }
    const r = await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data,
      select: { isOpen: true, busyExtraMinutes: true },
    });
    const parts = [
      input.is_open !== undefined && (r.isOpen ? 'Restoran siparişe açıldı' : 'Restoran siparişe kapatıldı'),
      input.busy_extra_minutes !== undefined &&
        (r.busyExtraMinutes ? `Yoğun mod: +${r.busyExtraMinutes} dk` : 'Yoğun mod kapatıldı'),
    ].filter(Boolean);
    return { result: r, action: parts.join(', '), menuChanged: true };
  }
}
