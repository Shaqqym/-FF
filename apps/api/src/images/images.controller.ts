import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ImagesService } from './images.service.js';

/** Fotoğraflar herkese açıktır (müşteri uygulaması giriş yapmadan görür). */
@Controller('images')
export class ImagesController {
  constructor(private readonly images: ImagesService) {}

  @Get(':id')
  async get(@Param('id') id: string, @Res() res: Response) {
    const image = await this.images.get(id);
    res.set({
      'Content-Type': image.mimeType,
      'Content-Length': String(image.data.length),
      // Bir fotoğrafın içeriği hiç değişmez: yeni fotoğraf yeni adres alır
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(Buffer.from(image.data));
  }
}
