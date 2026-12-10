import {
  normalizeTrPhone,
  type MenuCategoryInput,
  type MenuItemInput,
  type RestaurantSettingsInput,
} from '@uff/shared';
import { z } from 'zod';

/** Kuruş cinsinden tutar: 0 ile 100.000 TL arası tam sayı */
const kurus = (label: string) =>
  z
    .number({ error: `${label} sayı olmalı` })
    .int(`${label} kuruş cinsinden tam sayı olmalı`)
    .min(0, `${label} negatif olamaz`)
    .max(10_000_000, `${label} çok yüksek`);

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} en fazla ${max} karakter olabilir`)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null));

export const restaurantSettingsSchema: z.ZodType<RestaurantSettingsInput> =
  z.object({
    name: z
      .string()
      .trim()
      .min(2, 'Restoran adı en az 2 karakter olmalı')
      .max(80)
      .optional(),
    description: optionalText(300, 'Açıklama'),
    address: z
      .string()
      .trim()
      .min(10, 'Adresi biraz daha ayrıntılı yazın')
      .max(300)
      .optional(),
    phone: z
      .string()
      .trim()
      .nullish()
      .transform((v, ctx) => {
        if (!v) return v === undefined ? undefined : null;
        const digits = v.replace(/\D/g, '');
        // Cep telefonu ya da sabit hat (0XXX XXX XX XX) kabul edilir
        const phone =
          normalizeTrPhone(v) ??
          (/^0\d{10}$/.test(digits) ? digits : null) ??
          (/^\d{10}$/.test(digits) ? `0${digits}` : null);
        if (!phone) {
          ctx.addIssue({
            code: 'custom',
            message: 'Telefon numarası 0XXX XXX XX XX biçiminde olmalı',
          });
          return z.NEVER;
        }
        return phone;
      }),
    cuisines: z
      .array(z.string().trim().min(1).max(30))
      .max(10, 'En fazla 10 mutfak etiketi eklenebilir')
      .optional(),
    etaMinutes: z
      .number({ error: 'Teslimat süresi sayı olmalı' })
      .int()
      .min(5, 'Teslimat süresi en az 5 dakika olmalı')
      .max(180, 'Teslimat süresi en fazla 180 dakika olabilir')
      .optional(),
    prepMinutes: z
      .number({ error: 'Hazırlanma süresi sayı olmalı' })
      .int()
      .min(1, 'Hazırlanma süresi en az 1 dakika olmalı')
      .max(120, 'Hazırlanma süresi en fazla 120 dakika olabilir')
      .optional(),
    busyExtraMinutes: z
      .number({ error: 'Yoğunluk süresi sayı olmalı' })
      .int()
      .min(0)
      .max(90, 'Yoğunlukta en fazla 90 dakika eklenebilir')
      .optional(),
    minOrderAmount: kurus('Minimum sipariş tutarı').optional(),
    deliveryFee: kurus('Teslimat ücreti').optional(),
    isOpen: z.boolean({ error: 'isOpen true veya false olmalı' }).optional(),
  }) as z.ZodType<RestaurantSettingsInput>;

export const menuCategorySchema: z.ZodType<MenuCategoryInput> = z.object({
  name: z
    .string({ error: 'Kategori adı gerekli' })
    .trim()
    .min(1, 'Kategori adı gerekli')
    .max(50, 'Kategori adı en fazla 50 karakter olabilir'),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

export const menuCategoryUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Kategori adı gerekli')
    .max(50, 'Kategori adı en fazla 50 karakter olabilir')
    .optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
}) as z.ZodType<Partial<MenuCategoryInput>>;

const menuItemFields = {
  name: z
    .string({ error: 'Ürün adı gerekli' })
    .trim()
    .min(1, 'Ürün adı gerekli')
    .max(80, 'Ürün adı en fazla 80 karakter olabilir'),
  description: optionalText(300, 'Açıklama'),
  price: kurus('Fiyat').min(1, 'Fiyat 0 olamaz'),
  categoryId: z.string().min(1).nullish(),
  available: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
};

export const menuItemSchema = z.object(
  menuItemFields,
) as z.ZodType<MenuItemInput>;

export const menuItemUpdateSchema = z
  .object(menuItemFields)
  .partial() as z.ZodType<Partial<MenuItemInput>>;
