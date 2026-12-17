import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { formatTRY, PACKAGE_SIZE_INFO } from '@uff/shared';
import type {
  CampaignDto,
  CampaignInput,
  ReviewDto,
  ReviewsPage,
  SurprisePackageDto,
  SurprisePackageInput,
} from '@uff/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { PushService } from '../platform/push.service.js';
import { SettingsService } from '../platform/settings.service.js';
import {
  campaignToDto,
  packageToDto,
  visibleRestaurant,
} from '../restaurants/restaurants.service.js';
import { reviewToDto } from './customer-growth.service.js';

const liveCampaign = (now: Date) => ({
  active: true,
  OR: [{ endsAt: null }, { endsAt: { gt: now } }],
});

const livePackage = (now: Date) => ({
  cancelledAt: null,
  remaining: { gt: 0 },
  availableUntil: { gt: now },
});

/** Yorumlar, kampanyalar ve sürpriz paketler (panel + müşteri listeleri). */
/** Aynı restoranın paket bildirimleri arasında en az bu kadar süre (spam olmasın) */
const PACKAGE_PUSH_COOLDOWN_MS = 30 * 60_000;

@Injectable()
export class RestaurantGrowthService {
  private readonly lastPackagePush = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly push: PushService,
  ) {}

  // --- Yorumlar ---

  async reviews(restaurantId: string, forPanel: boolean): Promise<ReviewsPage> {
    const [rows, agg, dist] = await Promise.all([
      this.prisma.review.findMany({
        where: { restaurantId },
        orderBy: { createdAt: 'desc' },
        take: forPanel ? 200 : 30,
        include: {
          customer: { select: { name: true } },
          order: {
            select: {
              code: true,
              items: { select: { name: true, quantity: true } },
            },
          },
        },
      }),
      this.prisma.review.aggregate({
        where: { restaurantId },
        _avg: { restaurantRating: true, orderRating: true },
        _count: { _all: true },
      }),
      this.prisma.review.groupBy({
        by: ['restaurantRating'],
        where: { restaurantId },
        _count: { _all: true },
      }),
    ]);
    const round = (n: number | null) => Math.round((n ?? 0) * 10) / 10;
    const distribution = [1, 2, 3, 4, 5].map(
      (s) => dist.find((d) => d.restaurantRating === s)?._count._all ?? 0,
    );
    return {
      summary: {
        average: round(agg._avg.restaurantRating),
        orderAverage: round(agg._avg.orderRating),
        count: agg._count._all,
        distribution,
      },
      // Müşteri uygulamasında sipariş kodu gösterilmez
      reviews: rows.map((r) =>
        reviewToDto(forPanel ? r : { ...r, order: undefined }),
      ),
    };
  }

  async reply(
    restaurantId: string,
    reviewId: string,
    reply: string | null,
  ): Promise<ReviewDto> {
    const found = await this.prisma.review.findFirst({
      where: { id: reviewId, restaurantId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Yorum bulunamadı');
    const review = await this.prisma.review.update({
      where: { id: reviewId },
      data: { reply, repliedAt: reply ? new Date() : null },
      include: {
        customer: { select: { name: true } },
        order: {
          select: {
            code: true,
            items: { select: { name: true, quantity: true } },
          },
        },
      },
    });
    return reviewToDto(review);
  }

  // --- Kampanyalar ---

  /** Müşteri uygulaması: şehirdeki geçerli kampanyalar */
  async liveCampaigns(citySlug: string): Promise<CampaignDto[]> {
    const rows = await this.prisma.campaign.findMany({
      where: {
        ...liveCampaign(new Date()),
        restaurant: { city: { slug: citySlug }, testOnly: false, ...visibleRestaurant },
      },
      include: { restaurant: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(campaignToDto);
  }

  async campaigns(restaurantId: string): Promise<CampaignDto[]> {
    const rows = await this.prisma.campaign.findMany({
      where: { restaurantId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(campaignToDto);
  }

  async createCampaign(
    restaurantId: string,
    input: CampaignInput,
  ): Promise<CampaignDto> {
    const row = await this.prisma.campaign.create({
      data: {
        restaurantId,
        title: input.title,
        description: input.description ?? null,
        type: input.type,
        value: input.value,
        minOrderAmount: input.minOrderAmount ?? 0,
        active: input.active ?? true,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
      },
    });
    return campaignToDto(row);
  }

  async updateCampaign(
    restaurantId: string,
    id: string,
    input: Partial<CampaignInput>,
  ): Promise<CampaignDto> {
    await this.ownCampaign(restaurantId, id);
    const { endsAt, ...rest } = input;
    const row = await this.prisma.campaign.update({
      where: { id },
      data: {
        ...rest,
        ...(endsAt !== undefined
          ? { endsAt: endsAt ? new Date(endsAt) : null }
          : {}),
      },
    });
    return campaignToDto(row);
  }

  async deleteCampaign(restaurantId: string, id: string) {
    await this.ownCampaign(restaurantId, id);
    await this.prisma.campaign.delete({ where: { id } });
    return { id };
  }

  private async ownCampaign(restaurantId: string, id: string) {
    const c = await this.prisma.campaign.findFirst({
      where: { id, restaurantId },
      select: { id: true },
    });
    if (!c) throw new NotFoundException('Kampanya bulunamadı');
  }

  // --- Sürpriz paketler (rafta kalmasın) ---

  /** Müşteri uygulaması: şehirde satıştaki paketler (açık restoranlar) */
  async livePackages(citySlug: string): Promise<SurprisePackageDto[]> {
    const rows = await this.prisma.surprisePackage.findMany({
      where: {
        ...livePackage(new Date()),
        restaurant: {
          city: { slug: citySlug },
          isOpen: true,
          testOnly: false,
          ...visibleRestaurant,
        },
      },
      include: { restaurant: { select: { name: true, imageUrl: true } } },
      orderBy: { availableUntil: 'asc' },
      take: 100,
    });
    return rows.map(packageToDto);
  }

  /** Panel: son 7 günün paketleri */
  async packages(restaurantId: string): Promise<SurprisePackageDto[]> {
    const rows = await this.prisma.surprisePackage.findMany({
      where: {
        restaurantId,
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(packageToDto);
  }

  async createPackage(
    restaurantId: string,
    input: SurprisePackageInput,
  ): Promise<SurprisePackageDto> {
    const { packageMaxPrices } = await this.settings.get();
    const max = packageMaxPrices[input.size];
    const info = PACKAGE_SIZE_INFO[input.size];
    if (input.price > max)
      throw new BadRequestException(
        `${info.label} (${info.portions}) en fazla ${formatTRY(max)} olabilir`,
      );
    const row = await this.prisma.surprisePackage.create({
      data: {
        restaurantId,
        size: input.size,
        title: input.title,
        description: input.description ?? null,
        originalPrice: input.originalPrice,
        price: input.price,
        quantity: input.quantity,
        remaining: input.quantity,
        availableUntil: new Date(Date.now() + input.durationMinutes * 60_000),
      },
      include: {
        restaurant: { select: { name: true, imageUrl: true, isOpen: true, suspendedAt: true, deletedAt: true } },
      },
    });
    const r = row.restaurant;
    const last = this.lastPackagePush.get(restaurantId) ?? 0;
    // Bütün müşterilere bildirim (restoran açık ve görünürse; 30 dk'da bir)
    if (r.isOpen && !r.suspendedAt && !r.deletedAt && Date.now() - last > PACKAGE_PUSH_COOLDOWN_MS) {
      this.lastPackagePush.set(restaurantId, Date.now());
      this.push.fire(
        this.push.toAllCustomers({
          title: `🎁 ${r.name} sürpriz paket açtı!`,
          body: `${info.label} (${info.portions}) ${formatTRY(row.originalPrice)} yerine ${formatTRY(row.price)}. Son ${row.quantity} adet, kaçırma!`,
          data: { type: 'package', restaurantId },
        }),
      );
    }
    return packageToDto(row);
  }

  /** Satışı durdur (alınanlar geçerli kalır) */
  async cancelPackage(
    restaurantId: string,
    id: string,
  ): Promise<SurprisePackageDto> {
    const found = await this.prisma.surprisePackage.findFirst({
      where: { id, restaurantId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Paket bulunamadı');
    const row = await this.prisma.surprisePackage.update({
      where: { id },
      data: { cancelledAt: new Date() },
    });
    return packageToDto(row);
  }
}
