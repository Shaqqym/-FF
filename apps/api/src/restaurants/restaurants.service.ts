import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isWithinHours,
  type CourierDto,
  type CustomerBlockDto,
  type OpeningHours,
} from '@uff/shared';
import type {
  PackageSize,
  CampaignDto,
  RatingSummary,
  SurprisePackageDto,
  RestaurantDetail,
  RestaurantSettingsInput,
  RestaurantSummary,
} from '@uff/shared';
import { Prisma } from '../generated/prisma/client.js';
import { ImagesService } from '../images/images.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../platform/settings.service.js';

export const summarySelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  cuisines: true,
  imageUrl: true,
  address: true,
  phone: true,
  etaMinutes: true,
  prepMinutes: true,
  busyExtraMinutes: true,
  minOrderAmount: true,
  deliveryFee: true,
  isOpen: true,
  deliveryAreas: true,
  openingHours: true,
  autoOpenClose: true,
} as const;

/**
 * Müşteri uygulamasında görünen restoranlar: yönetimin askıya aldığı ya da
 * sildiği restoranlar listelenmez ve sipariş alamaz.
 */
export const visibleRestaurant = {
  suspendedAt: null,
  deletedAt: null,
} as const;

export const SUSPENDED_MESSAGE =
  'Restoranınız ÜFF yönetimi tarafından geçici olarak kapatıldı. Siparişe açmak için ÜFF ile iletişime geçin.';

/** Veritabanındaki JSON alanını tipli hâle getirir */
export function toSummary<T extends { openingHours: unknown }>(
  r: T,
): Omit<T, 'openingHours'> & { openingHours: OpeningHours | null } {
  return {
    ...r,
    openingHours: Array.isArray(r.openingHours)
      ? (r.openingHours as OpeningHours)
      : null,
  };
}

export function toCouriers(value: unknown): CourierDto[] {
  return Array.isArray(value) ? (value as CourierDto[]) : [];
}

@Injectable()
export class RestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImagesService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Ücretsiz teslimat kampanyası açıksa müşteriye teslimat 0 gösterilir,
   * restoranın kendi ücreti originalDeliveryFee'de kalır (panel bunu düzenler).
   */
  private async withDeliveryCampaign<T extends { deliveryFee: number }>(rows: T[]) {
    const { freeDelivery } = await this.settings.get();
    if (!freeDelivery) return rows;
    return rows.map((r) => ({ ...r, deliveryFee: 0, originalDeliveryFee: r.deliveryFee }));
  }

  /** Bir şehrin restoranları; açık olanlar önce. Puan, kampanya ve paket sayısıyla. */
  /**
   * Müşteri uygulamasının restoran listesi. Test restoranları (testOnly)
   * yalnızca test hesaplarına (ör. App Store inceleme hesabı) görünür.
   */
  async list(citySlug: string, tester = false): Promise<RestaurantSummary[]> {
    const now = new Date();
    const rows = await this.prisma.restaurant.findMany({
      where: {
        city: { slug: citySlug },
        ...visibleRestaurant,
        ...(tester ? {} : { testOnly: false }),
      },
      select: {
        ...summarySelect,
        campaigns: {
          where: {
            active: true,
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, title: true, type: true, value: true, minOrderAmount: true },
        },
        _count: {
          select: {
            campaigns: {
              where: {
                active: true,
                OR: [{ endsAt: null }, { endsAt: { gt: now } }],
              },
            },
            surprisePackages: {
              where: {
                cancelledAt: null,
                remaining: { gt: 0 },
                availableUntil: { gt: now },
              },
            },
          },
        },
      },
      orderBy: [{ isOpen: 'desc' }, { name: 'asc' }],
    });
    const ratings = await this.ratings(rows.map((r) => r.id));
    return this.withDeliveryCampaign(
      rows.map(({ _count, campaigns, ...r }) => ({
        ...toSummary(r),
        rating: ratings.get(r.id) ?? null,
        campaignCount: _count.campaigns,
        packageCount: _count.surprisePackages,
        topCampaign: campaigns[0] ?? null,
      })),
    );
  }

  /** Restoranların ortalama puanı (restoran puanı, 1 ondalık) */
  async ratings(ids: string[]): Promise<Map<string, RatingSummary>> {
    if (!ids.length) return new Map();
    const groups = await this.prisma.review.groupBy({
      by: ['restaurantId'],
      where: { restaurantId: { in: ids } },
      _avg: { restaurantRating: true },
      _count: { _all: true },
    });
    return new Map(
      groups.map((g) => [
        g.restaurantId,
        {
          average: Math.round((g._avg.restaurantRating ?? 0) * 10) / 10,
          count: g._count._all,
        },
      ]),
    );
  }

  async get(id: string): Promise<RestaurantDetail> {
    const now = new Date();
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id },
      select: {
        ...summarySelect,
        suspendedAt: true,
        deletedAt: true,
        campaigns: {
          where: {
            active: true,
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
          orderBy: { createdAt: 'desc' },
        },
        surprisePackages: {
          where: {
            cancelledAt: null,
            remaining: { gt: 0 },
            availableUntil: { gt: now },
          },
          orderBy: { availableUntil: 'asc' },
        },
        categories: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
            items: {
              where: { archivedAt: null },
              orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
              select: {
                id: true,
                name: true,
                description: true,
                price: true,
                available: true,
                imageUrl: true,
              },
            },
          },
        },
      },
    });
    if (!restaurant || restaurant.deletedAt)
      throw new NotFoundException('Restoran bulunamadı');
    const ratings = await this.ratings([id]);
    // Askıdaki restoran (panel bu ucu kullandığı için) kapalı görünür
    const { suspendedAt, deletedAt: _deleted, ...rest } = restaurant;
    const [summary] = await this.withDeliveryCampaign([toSummary(rest)]);
    return {
      ...summary!,
      ...(suspendedAt ? { isOpen: false } : {}),
      rating: ratings.get(id) ?? null,
      campaigns: restaurant.campaigns.map(campaignToDto),
      surprisePackages: restaurant.surprisePackages.map(packageToDto),
    };
  }

  async updateSettings(
    id: string,
    input: RestaurantSettingsInput,
  ): Promise<RestaurantSummary> {
    const current = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { openingHours: true, autoOpenClose: true, suspendedAt: true },
    });
    if (!current) throw new NotFoundException('Restoran bulunamadı');
    if (current.suspendedAt && input.isOpen === true)
      throw new BadRequestException(SUSPENDED_MESSAGE);
    const { openingHours, ...rest } = input;
    const data: Prisma.RestaurantUpdateInput = { ...rest };
    if (openingHours !== undefined)
      data.openingHours =
        openingHours === null
          ? Prisma.DbNull
          : (openingHours as unknown as Prisma.InputJsonValue);

    // Otomatik açma/kapama açıldıysa ya da saatler değiştiyse hemen uygula
    const hours =
      openingHours !== undefined
        ? openingHours
        : toSummary(current).openingHours;
    const auto = input.autoOpenClose ?? current.autoOpenClose;
    const scheduleChanged =
      openingHours !== undefined || input.autoOpenClose !== undefined;
    if (current.suspendedAt) {
      // Askıdayken saat ayarı kaydedilir ama restoran açılmaz
      data.isOpen = false;
      data.scheduleOpen = null;
    } else if (auto && hours && scheduleChanged && input.isOpen === undefined) {
      const open = isWithinHours(hours);
      data.isOpen = open;
      data.scheduleOpen = open;
    } else if (!auto) {
      data.scheduleOpen = null;
    }

    const updated = await this.prisma.restaurant.update({
      where: { id },
      data,
      select: summarySelect,
    });
    return toSummary(updated);
  }

  /**
   * Çalışma saatlerine göre restoranları açar/kapatır. Yalnızca saat sınırı
   * geçildiğinde değiştirir; restoran arada elle açıp kapattıysa bir sonraki
   * açılış/kapanış saatine kadar dokunmaz. Değişen restoranların id'leri döner.
   */
  async applySchedules(now: Date = new Date()): Promise<string[]> {
    const rows = await this.prisma.restaurant.findMany({
      where: {
        autoOpenClose: true,
        openingHours: { not: Prisma.DbNull },
        ...visibleRestaurant,
      },
      select: { id: true, openingHours: true, scheduleOpen: true },
    });
    const changed: string[] = [];
    for (const r of rows) {
      const hours = toSummary(r).openingHours;
      if (!hours) continue;
      const open = isWithinHours(hours, now);
      if (r.scheduleOpen === open) continue;
      await this.prisma.restaurant.update({
        where: { id: r.id },
        data: { isOpen: open, scheduleOpen: open },
      });
      changed.push(r.id);
    }
    return changed;
  }

  async couriers(id: string): Promise<CourierDto[]> {
    const r = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { couriers: true },
    });
    if (!r) throw new NotFoundException('Restoran bulunamadı');
    return toCouriers(r.couriers);
  }

  async setCouriers(id: string, couriers: CourierDto[]): Promise<CourierDto[]> {
    await this.ensureExists(id);
    const r = await this.prisma.restaurant.update({
      where: { id },
      data: { couriers: couriers as unknown as Prisma.InputJsonValue },
      select: { couriers: true },
    });
    return toCouriers(r.couriers);
  }

  /** Kapak fotoğrafını değiştirir (null: kaldırır); eskisi silinir. */
  async setImage(
    id: string,
    image: { data: Buffer; mimeType: string } | null,
  ): Promise<RestaurantSummary> {
    const current = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { imageUrl: true },
    });
    if (!current) throw new NotFoundException('Restoran bulunamadı');
    const imageUrl = image
      ? await this.images.save(id, image.data, image.mimeType)
      : null;
    const updated = await this.prisma.restaurant.update({
      where: { id },
      data: { imageUrl },
      select: summarySelect,
    });
    await this.images.remove(id, current.imageUrl);
    return toSummary(updated);
  }

  // ---- Engellenen müşteriler ----

  async blocks(restaurantId: string): Promise<CustomerBlockDto[]> {
    const rows = await this.prisma.customerBlock.findMany({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(blockToDto);
  }

  /** Siparişi veren müşteriyi engeller (zaten engelliyse sebebi günceller). */
  async block(
    restaurantId: string,
    orderId: string,
    reason: string | null,
  ): Promise<CustomerBlockDto> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        restaurantId: true,
        customerId: true,
        customerName: true,
        customerPhone: true,
      },
    });
    if (!order || order.restaurantId !== restaurantId)
      throw new NotFoundException('Sipariş bulunamadı');
    const row = await this.prisma.customerBlock.upsert({
      where: {
        restaurantId_customerId: { restaurantId, customerId: order.customerId },
      },
      create: {
        restaurantId,
        customerId: order.customerId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        reason,
      },
      update: { reason },
    });
    return blockToDto(row);
  }

  async unblock(
    restaurantId: string,
    blockId: string,
  ): Promise<{ id: string }> {
    const { count } = await this.prisma.customerBlock.deleteMany({
      where: { id: blockId, restaurantId },
    });
    if (!count) throw new NotFoundException('Engel bulunamadı');
    return { id: blockId };
  }

  async isBlocked(restaurantId: string, customerId: string): Promise<boolean> {
    const found = await this.prisma.customerBlock.findUnique({
      where: { restaurantId_customerId: { restaurantId, customerId } },
      select: { id: true },
    });
    return !!found;
  }

  async ensureExists(id: string): Promise<void> {
    const found = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Restoran bulunamadı');
  }
}

function blockToDto(b: {
  id: string;
  customerName: string;
  customerPhone: string;
  reason: string | null;
  createdAt: Date;
}): CustomerBlockDto {
  return {
    id: b.id,
    customerName: b.customerName,
    customerPhone: b.customerPhone,
    reason: b.reason,
    createdAt: b.createdAt.toISOString(),
  };
}

type CampaignRow = {
  id: string;
  restaurantId: string;
  title: string;
  description: string | null;
  type: 'PERCENT' | 'AMOUNT';
  value: number;
  minOrderAmount: number;
  active: boolean;
  endsAt: Date | null;
};

export function campaignToDto(
  c: CampaignRow & { restaurant?: { name: string } },
): CampaignDto {
  return {
    id: c.id,
    restaurantId: c.restaurantId,
    ...(c.restaurant ? { restaurantName: c.restaurant.name } : {}),
    title: c.title,
    description: c.description,
    type: c.type,
    value: c.value,
    minOrderAmount: c.minOrderAmount,
    active: c.active,
    endsAt: c.endsAt?.toISOString() ?? null,
  };
}

type PackageRow = {
  id: string;
  size: PackageSize;
  restaurantId: string;
  title: string;
  description: string | null;
  originalPrice: number;
  price: number;
  quantity: number;
  remaining: number;
  availableUntil: Date;
  cancelledAt: Date | null;
  createdAt: Date;
};

export function packageToDto(
  p: PackageRow & { restaurant?: { name: string; imageUrl: string | null } },
): SurprisePackageDto {
  return {
    id: p.id,
    restaurantId: p.restaurantId,
    ...(p.restaurant
      ? {
          restaurantName: p.restaurant.name,
          restaurantImageUrl: p.restaurant.imageUrl,
        }
      : {}),
    size: p.size,
    title: p.title,
    description: p.description,
    originalPrice: p.originalPrice,
    price: p.price,
    quantity: p.quantity,
    remaining: p.remaining,
    availableUntil: p.availableUntil.toISOString(),
    cancelledAt: p.cancelledAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  };
}
