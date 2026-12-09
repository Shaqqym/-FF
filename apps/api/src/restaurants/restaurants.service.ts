import { Injectable, NotFoundException } from '@nestjs/common';
import type {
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

  /** Bir şehrin restoranları; açık olanlar önce. */
  list(citySlug: string): Promise<RestaurantSummary[]> {
    return this.prisma.restaurant.findMany({
      where: { city: { slug: citySlug } },
      select: summarySelect,
      orderBy: [{ isOpen: 'desc' }, { name: 'asc' }],
    });
  }

  async get(id: string): Promise<RestaurantDetail> {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id },
      select: {
        ...summarySelect,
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
    return restaurant;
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
