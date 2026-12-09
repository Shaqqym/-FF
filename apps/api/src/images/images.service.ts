import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { imageIdOf, imageUrlOf } from './images.js';

/** Fotoğrafları veritabanında saklar ve sunar. */
@Injectable()
export class ImagesService {
  constructor(private readonly prisma: PrismaService) {}

  async get(id: string): Promise<{ data: Uint8Array; mimeType: string }> {
    const image = await this.prisma.image.findUnique({
      where: { id },
      select: { data: true, mimeType: true },
    });
    if (!image) throw new NotFoundException('Fotoğraf bulunamadı');
    return image;
  }

  /** Yeni fotoğrafı kaydeder, adresini döner. */
  async save(
    restaurantId: string,
    data: Buffer,
    mimeType: string,
  ): Promise<string> {
    const image = await this.prisma.image.create({
      data: { restaurantId, data: new Uint8Array(data), mimeType },
      select: { id: true },
    });
    return imageUrlOf(image.id);
  }

  /** Artık kullanılmayan fotoğrafı siler (yalnızca o restoranın ise). */
  async remove(restaurantId: string, url: string | null): Promise<void> {
    const id = imageIdOf(url);
    if (!id) return;
    await this.prisma.image.deleteMany({ where: { id, restaurantId } });
  }
}
