import { Injectable } from '@nestjs/common';
import {
  DEFAULT_PACKAGE_MAX_PRICES,
  PACKAGE_SIZES,
  type PackageSize,
  type PlatformSettingsDto,
  type PlatformSettingsInput,
} from '@uff/shared';
import { PrismaService } from '../prisma/prisma.service.js';

/** Yeni kurulumda geçerli ayarlar: teslimat şimdilik ücretsiz (Aziz, 2026-12-14). */
export const DEFAULT_SETTINGS: PlatformSettingsDto = {
  freeDelivery: true,
  packageMaxPrices: { ...DEFAULT_PACKAGE_MAX_PRICES },
};

const CACHE_MS = 15_000;

/**
 * Yönetim panelinden değiştirilen platform ayarları. Sık okunduğu için kısa
 * süre bellekte tutulur; değiştirilince önbellek hemen yenilenir.
 */
@Injectable()
export class SettingsService {
  private cache: { value: PlatformSettingsDto; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<PlatformSettingsDto> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.value;
    const rows = await this.prisma.platformSetting.findMany();
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const prices = (map.get('packageMaxPrices') ?? {}) as Partial<Record<PackageSize, number>>;
    const value: PlatformSettingsDto = {
      freeDelivery:
        typeof map.get('freeDelivery') === 'boolean'
          ? (map.get('freeDelivery') as boolean)
          : DEFAULT_SETTINGS.freeDelivery,
      packageMaxPrices: Object.fromEntries(
        PACKAGE_SIZES.map((s) => [
          s,
          typeof prices[s] === 'number' ? prices[s] : DEFAULT_SETTINGS.packageMaxPrices[s],
        ]),
      ) as Record<PackageSize, number>,
    };
    this.cache = { value, at: Date.now() };
    return value;
  }

  async update(input: PlatformSettingsInput): Promise<PlatformSettingsDto> {
    const current = await this.get();
    const next: PlatformSettingsDto = {
      freeDelivery: input.freeDelivery ?? current.freeDelivery,
      packageMaxPrices: { ...current.packageMaxPrices, ...input.packageMaxPrices },
    };
    await this.prisma.$transaction([
      this.prisma.platformSetting.upsert({
        where: { key: 'freeDelivery' },
        create: { key: 'freeDelivery', value: next.freeDelivery },
        update: { value: next.freeDelivery },
      }),
      this.prisma.platformSetting.upsert({
        where: { key: 'packageMaxPrices' },
        create: { key: 'packageMaxPrices', value: next.packageMaxPrices },
        update: { value: next.packageMaxPrices },
      }),
    ]);
    this.cache = null;
    return this.get();
  }

  /** Müşteriden alınacak teslimat ücreti (kampanya açıksa 0) */
  async deliveryFee(restaurantFee: number) {
    const { freeDelivery } = await this.get();
    return freeDelivery
      ? { deliveryFee: 0, waived: restaurantFee }
      : { deliveryFee: restaurantFee, waived: 0 };
  }

  /** Testlerde önbelleği temizlemek için */
  invalidate() {
    this.cache = null;
  }
}
