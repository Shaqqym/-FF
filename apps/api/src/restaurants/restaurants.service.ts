import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CampaignDto,
  RatingSummary,
  SurprisePackageDto,
  RestaurantDetail,
  RestaurantSettingsInput,
  RestaurantSummary,
} from '@uff/shared';
import { ImagesService } from '../images/images.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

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
} as const;

@Injectable()
export class RestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImagesService,
  ) {}

  /** Bir şehrin restoranları; açık olanlar önce. Puan, kampanya ve paket sayısıyla. */
  async list(citySlug: string): Promise<RestaurantSummary[]> {
    const now = new Date();
    const rows = await this.prisma.restaurant.findMany({
      where: { city: { slug: citySlug } },
      select: {
        ...summarySelect,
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
    return rows.map(({ _count, ...r }) => ({
      ...r,
      rating: ratings.get(r.id) ?? null,
      campaignCount: _count.campaigns,
      packageCount: _count.surprisePackages,
    }));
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
    if (!restaurant) throw new NotFoundException('Restoran bulunamadı');
    const ratings = await this.ratings([id]);
    return {
      ...restaurant,
      rating: ratings.get(id) ?? null,
      campaigns: restaurant.campaigns.map(campaignToDto),
      surprisePackages: restaurant.surprisePackages.map(packageToDto),
    };
  }

  async updateSettings(
    id: string,
    input: RestaurantSettingsInput,
  ): Promise<RestaurantSummary> {
    await this.ensureExists(id);
    return this.prisma.restaurant.update({
      where: { id },
      data: input,
      select: summarySelect,
    });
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
    return updated;
  }

  async ensureExists(id: string): Promise<void> {
    const found = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Restoran bulunamadı');
  }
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
