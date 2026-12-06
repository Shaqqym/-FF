import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

/**
 * Veritabanı bağlantısı ilk sorguda açılır; API veritabanı olmadan da ayağa kalkar.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString:
          process.env.DATABASE_URL ?? 'postgresql://uff:uff@localhost:5432/uff',
      }),
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
