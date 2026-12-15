import type {
  CampaignInput,
  ReviewInput,
  SurprisePackageInput,
} from '@uff/shared';
import { z } from 'zod';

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

const stars = (label: string) =>
  z
    .number({ error: `${label} için puan seçin` })
    .int()
    .min(1, `${label} için 1-5 arası puan seçin`)
    .max(5, `${label} için 1-5 arası puan seçin`);

export const reviewSchema = z.object({
  restaurantRating: stars('Restoran'),
  orderRating: stars('Sipariş'),
  comment: optionalText(600, 'Yorum'),
}) as z.ZodType<ReviewInput>;

export const replySchema = z.object({
  reply: z
    .string({ error: 'Cevap yazın' })
    .trim()
    .min(2, 'Cevap yazın')
    .max(600, 'Cevap en fazla 600 karakter olabilir'),
});

export const guessSchema = z.object({
  guess: z.string({ error: 'Tahmin yazın' }).trim().min(1).max(30),
});

export const moveSchema = z.object({
  guess: z.string().trim().min(1).max(30).optional(),
  answers: z.array(z.number().int().min(-1000).max(100_000)).max(10).optional(),
  number: z.number().int().optional(),
  flip: z.array(z.number().int()).min(1).max(2).optional(),
});

const campaignFields = {
  title: z
    .string({ error: 'Kampanya adı gerekli' })
    .trim()
    .min(2, 'Kampanya adı gerekli')
    .max(60, 'Kampanya adı en fazla 60 karakter olabilir'),
  description: optionalText(200, 'Açıklama'),
  type: z.enum(['PERCENT', 'AMOUNT'], { error: 'İndirim türü seçin' }),
  value: z.number({ error: 'İndirim sayı olmalı' }).int().min(1, 'İndirim 0 olamaz'),
  minOrderAmount: kurus('Minimum sepet').optional(),
  active: z.boolean().optional(),
  endsAt: z.iso
    .datetime({ error: 'Bitiş tarihi geçersiz' })
    .nullish(),
};

const percentOk = (c: { type?: string; value?: number }) =>
  c.type !== 'PERCENT' || c.value === undefined || c.value <= 90;

export const campaignSchema = z
  .object(campaignFields)
  .refine(percentOk, {
    message: 'Yüzde indirim en fazla %90 olabilir',
  }) as unknown as z.ZodType<CampaignInput>;

export const campaignUpdateSchema = z
  .object(campaignFields)
  .partial()
  .refine(percentOk, {
    message: 'Yüzde indirim en fazla %90 olabilir',
  }) as unknown as z.ZodType<Partial<CampaignInput>>;

export const packageSchema = z
  .object({
    size: z.enum(['SMALL', 'MEDIUM', 'LARGE'], { error: 'Paket boyunu seç (küçük, orta, büyük)' }),
    title: z
      .string({ error: 'Paket adı gerekli' })
      .trim()
      .min(2, 'Paket adı gerekli')
      .max(60, 'Paket adı en fazla 60 karakter olabilir'),
    description: optionalText(300, 'Açıklama'),
    originalPrice: kurus('Normal fiyat').min(1, 'Normal fiyatı yazın'),
    price: kurus('Paket fiyatı').min(1, 'Paket fiyatını yazın'),
    quantity: z
      .number({ error: 'Adet sayı olmalı' })
      .int()
      .min(1, 'En az 1 adet olmalı')
      .max(100, 'En fazla 100 adet olabilir'),
    durationMinutes: z
      .number({ error: 'Süre sayı olmalı' })
      .int()
      .min(15, 'Süre en az 15 dakika olmalı')
      .max(12 * 60, 'Süre en fazla 12 saat olabilir'),
  })
  .refine((p) => p.price < p.originalPrice, {
    message: 'Paket fiyatı normal fiyattan düşük olmalı',
  }) as unknown as z.ZodType<SurprisePackageInput>;

export const assistantSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(20_000, 'Mesaj çok uzun'),
      }),
    )
    .min(1, 'Mesaj yazın')
    .max(40, 'Sohbet çok uzadı, yeni sohbet başlatın'),
  image: z
    .object({
      mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
      // ~4 MB base64
      data: z.string().min(10).max(5_600_000, 'Fotoğraf çok büyük'),
    })
    .nullish(),
});
