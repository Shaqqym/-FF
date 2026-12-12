import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Asistana menü fotoğrafı gönderilebildiği için JSON sınırı 100 KB yerine 6 MB
  app.useBodyParser('json', { limit: '6mb' });
  // Railway gibi bir vekil sunucunun arkasında: gerçek istemci IP'si (giriş sınırı için)
  app.set('trust proxy', 1);
  app.enableCors();
  app.setGlobalPrefix('api', { exclude: ['health'] });
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`ÜFF API http://localhost:${port} adresinde çalışıyor`);
}
await bootstrap();
