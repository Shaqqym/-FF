import { COUPON_CODE_RE, normalizeCouponCode, type PlatformCampaignInput } from '@uff/shared';
import { z } from 'zod';

const kurus = z.number().int().min(0).max(100_000_00);
const date = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Geçersiz tarih')
  .nullable()
  .optional();

export const platformCampaignSchema = z
  .object({
    title: z.string({ error: 'Kampanya adı gerekli' }).trim().min(2, 'Kampanya adı gerekli').max(60, 'Ad en fazla 60 karakter'),
    description: z.string().trim().max(300, 'Açıklama en fazla 300 karakter').nullable().optional(),
    kind: z.enum(['DISCOUNT', 'CASHBACK']),
    type: z.enum(['PERCENT', 'AMOUNT']),
    value: z.number({ error: 'Değer gerekli' }).int().min(1, 'Değer 0 olamaz'),
    maxAmount: kurus.min(1).nullable().optional(),
    minOrderAmount: kurus.optional(),
    code: z
      .string()
      .transform((s) => normalizeCouponCode(s))
      .refine((s) => !s || COUPON_CODE_RE.test(s), 'Kupon kodu 3-20 harf/rakam olmalı (boşluksuz)')
      .nullable()
      .optional(),
    hidden: z.boolean().optional(),
    firstOrderOnly: z.boolean().optional(),
    perCustomerLimit: z.number().int().min(1).max(1000).nullable().optional(),
    restaurantIds: z.array(z.string().min(1).max(40)).max(500).optional(),
    startsAt: date,
    endsAt: date,
    active: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'PERCENT' && v.value > 100)
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'Yüzde en fazla 100 olabilir' });
    if (v.type === 'AMOUNT' && v.value > 100_000_00)
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'Tutar çok yüksek' });
    if (v.kind === 'CASHBACK' && v.type === 'AMOUNT' && v.value % 100)
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'ÜFFpara iadesi tam TL olmalı (1 ÜFFpara = 1 TL)' });
  }) as unknown as z.ZodType<PlatformCampaignInput>;

export const activeSchema = z.object({ active: z.boolean() });

export const couponSchema = z.object({
  code: z.string().trim().min(1, 'Kupon kodunu yaz').max(30),
  restaurantId: z.string().min(1).max(40),
});
