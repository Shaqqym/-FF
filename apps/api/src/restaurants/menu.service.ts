import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  MenuCategoryInput,
  MenuItemInput,
  PanelMenu,
  PanelMenuCategory,
  PanelMenuItem,
} from '@uff/shared';
import { ImagesService } from '../images/images.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const categorySelect = { id: true, name: true, sortOrder: true } as const;
const itemSelect = {
  id: true,
  name: true,
  description: true,
  price: true,
  available: true,
  categoryId: true,
  sortOrder: true,
  imageUrl: true,
} as const;

/** Restoran panelinden menü yönetimi. */
@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImagesService,
  ) {}

  async getMenu(restaurantId: string): Promise<PanelMenu> {
    const [categories, items] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: { restaurantId },
        select: categorySelect,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.menuItem.findMany({
        where: { restaurantId, archivedAt: null },
        select: itemSelect,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
    ]);
    return { categories, items };
  }

  async createCategory(
    restaurantId: string,
    input: MenuCategoryInput,
  ): Promise<PanelMenuCategory> {
    const sortOrder =
      input.sortOrder ??
      ((
        await this.prisma.menuCategory.aggregate({
          where: { restaurantId },
          _max: { sortOrder: true },
        })
      )._max.sortOrder ?? -1) + 1;
    return this.prisma.menuCategory.create({
      data: { restaurantId, name: input.name, sortOrder },
      select: categorySelect,
    });
  }

  async updateCategory(
    restaurantId: string,
    id: string,
    input: Partial<MenuCategoryInput>,
  ): Promise<PanelMenuCategory> {
    await this.findCategory(id, restaurantId);
    return this.prisma.menuCategory.update({
      where: { id },
      data: input,
      select: categorySelect,
    });
  }

  /** Kategori silinir; içindeki ürünler "Kategorisiz"e düşer. */
  async deleteCategory(
    restaurantId: string,
    id: string,
  ): Promise<{ id: string }> {
    await this.findCategory(id, restaurantId);
    await this.prisma.menuCategory.delete({ where: { id } });
    return { id };
  }

  async createItem(
    restaurantId: string,
    input: MenuItemInput,
  ): Promise<PanelMenuItem> {
    const categoryId = input.categoryId ?? null;
    if (categoryId) await this.ensureCategoryOf(categoryId, restaurantId);
    return this.prisma.menuItem.create({
      data: {
        restaurantId,
        categoryId,
        name: input.name,
        description: input.description ?? null,
        price: input.price,
        available: input.available ?? true,
        sortOrder: input.sortOrder ?? 0,
      },
      select: itemSelect,
    });
  }

  async updateItem(
    restaurantId: string,
    id: string,
    input: Partial<MenuItemInput>,
  ): Promise<PanelMenuItem> {
    const item = await this.findItem(id, restaurantId);
    if (input.categoryId)
      await this.ensureCategoryOf(input.categoryId, item.restaurantId);
    return this.prisma.menuItem.update({
      where: { id },
      data: input,
      select: itemSelect,
    });
  }

  /** Ürün fotoğrafını değiştirir (null: kaldırır); eskisi silinir. */
  async setItemImage(
    restaurantId: string,
    id: string,
    image: { data: Buffer; mimeType: string } | null,
  ): Promise<PanelMenuItem> {
    const item = await this.findItem(id, restaurantId);
    const imageUrl = image
      ? await this.images.save(restaurantId, image.data, image.mimeType)
      : null;
    const updated = await this.prisma.menuItem.update({
      where: { id },
      data: { imageUrl },
      select: itemSelect,
    });
    await this.images.remove(restaurantId, item.imageUrl);
    return updated;
  }

  /**
   * Ürün menüden kaldırılır. Geçmiş siparişlerde adı geçtiği için kayıt
   * silinmez, arşivlenir.
   */
  async deleteItem(restaurantId: string, id: string): Promise<{ id: string }> {
    const item = await this.findItem(id, restaurantId);
    await this.prisma.menuItem.update({
      where: { id },
      data: { archivedAt: new Date(), available: false, imageUrl: null },
    });
    await this.images.remove(restaurantId, item.imageUrl);
    return { id };
  }

  /** restaurantId verilirse başka restoranın kategorisi "bulunamadı" sayılır. */
  private async findCategory(id: string, restaurantId?: string) {
    const c = await this.prisma.menuCategory.findUnique({
      where: { id },
      select: { id: true, restaurantId: true },
    });
    if (!c || (restaurantId && c.restaurantId !== restaurantId))
      throw new NotFoundException('Kategori bulunamadı');
    return c;
  }

  private async findItem(id: string, restaurantId: string) {
    const item = await this.prisma.menuItem.findFirst({
      where: { id, restaurantId, archivedAt: null },
      select: { id: true, restaurantId: true, imageUrl: true },
    });
    if (!item) throw new NotFoundException('Ürün bulunamadı');
    return item;
  }

  private async ensureCategoryOf(categoryId: string, restaurantId: string) {
    const c = await this.findCategory(categoryId).catch(() => null);
    if (!c || c.restaurantId !== restaurantId)
      throw new BadRequestException('Kategori bu restorana ait değil');
  }
}
