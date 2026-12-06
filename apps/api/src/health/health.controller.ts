import { Controller, Get } from '@nestjs/common';
import { LAUNCH_CITY } from '@uff/shared';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    let database: 'up' | 'down' = 'down';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'up';
    } catch {
      database = 'down';
    }
    return {
      status: 'ok',
      service: 'uff-api',
      launchCity: LAUNCH_CITY.name,
      database,
    };
  }
}
