import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  app.setGlobalPrefix('api', { exclude: ['health'] });
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`ÜFF API http://localhost:${port} adresinde çalışıyor`);
}
await bootstrap();
