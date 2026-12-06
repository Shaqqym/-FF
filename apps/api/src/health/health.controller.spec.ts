import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('veritabanı yokken de ok döner', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: PrismaService,
          useValue: { $queryRaw: () => Promise.reject(new Error('db yok')) },
        },
      ],
    }).compile();

    const result = await moduleRef.get(HealthController).check();
    expect(result).toMatchObject({
      status: 'ok',
      launchCity: 'Isparta',
      database: 'down',
    });
  });
});
