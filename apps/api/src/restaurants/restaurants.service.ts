import { Injectable, NotFoundException } from '@nestjs/common';
import type { RestaurantDetail, RestaurantSummary } from '@uff/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const summarySelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  cuisines: true,
  imageUrl: true,
  address: true,
  etaMinutes: true,
  minOrderAmount: true,
  deliveryFee: true,
  isOpen: true,
} as const;

@Injectable()
export class RestaurantsService {
  constructor(private readonly prisma: PrismaService) {}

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
              orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
              select: {
                id: true,
                name: true,
                description: true,
                price: true,
                available: true,
              },
            },
          },
        },
      },
    });
    if (!restaurant) throw new NotFoundException('Restoran bulunamadı');
    return restaurant;
  }

  async setOpen(id: string, isOpen: boolean): Promise<RestaurantSummary> {
    await this.ensureExists(id);
    return this.prisma.restaurant.update({
      where: { id },
      data: { isOpen },
      select: summarySelect,
    });
  }

  async ensureExists(id: string): Promise<void> {
    const found = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Restoran bulunamadı');
  }
}
