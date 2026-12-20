import {
  ALL_PAYMENT_METHODS,
  isDeliveryArea,
  OrderStatus,
  normalizeTrPhone,
  type CreateOrderRequest,
  type PaymentMethod,
  type UpdateOrderStatusRequest,
} from '@uff/shared';
import { z } from 'zod';
import { courierSchema } from '../restaurants/restaurants.schemas.js';

export const createOrderSchema: z.ZodType<CreateOrderRequest> = z.object({
  restaurantId: z
    .string({ error: 'Restoran seçilmeli' })
    .min(1, 'Restoran seçilmeli'),
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z
          .number({ error: 'Adet sayı olmalı' })
          .int('Adet tam sayı olmalı')
          .min(1, 'Adet en az 1 olmalı')
          .max(50, 'Bir üründen en fazla 50 adet sipariş verilebilir'),
      }),
      { error: 'Sepet boş' },
    )
    .max(50, 'Sepette çok fazla ürün var'),
  surprisePackages: z
    .array(
      z.object({
        packageId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .max(10)
    .optional(),
  usePoints: z.boolean().optional(),
  campaignId: z.string().max(40).nullable().optional(),
  platformCampaignId: z.string().max(40).nullable().optional(),
  couponCode: z.string().trim().max(30).optional(),
  deliveryArea: z
    .string()
    .refine(isDeliveryArea, 'Teslimat mahallesi listede yok')
    .optional(),
  paymentMethod: z
    .string()
    .refine(
      (m): m is PaymentMethod =>
        (ALL_PAYMENT_METHODS as readonly string[]).includes(m),
      'Bu ödeme yöntemi şu an kullanılamıyor',
    ),
  customerName: z
    .string({ error: 'Ad soyad gerekli' })
    .trim()
    .min(2, 'Ad soyad gerekli')
    .max(80),
  customerPhone: z
    .string({ error: 'Telefon numarası gerekli' })
    .transform((v, ctx) => {
      const phone = normalizeTrPhone(v);
      if (!phone) {
        ctx.addIssue({
          code: 'custom',
          message: 'Telefon numarası 05XX XXX XX XX biçiminde olmalı',
        });
        return z.NEVER;
      }
      return phone;
    }),
  deliveryAddress: z
    .string({ error: 'Teslimat adresi gerekli' })
    .trim()
    .min(10, 'Teslimat adresini biraz daha ayrıntılı yazın')
    .max(500),
  note: z
    .string()
    .trim()
    .max(300, 'Not en fazla 300 karakter olabilir')
    .optional(),
}).refine(
  (o) => o.items.length > 0 || (o.surprisePackages?.length ?? 0) > 0,
  { message: 'Sepet boş', path: ['items'] },
) as z.ZodType<CreateOrderRequest>;

export const updateOrderStatusSchema: z.ZodType<UpdateOrderStatusRequest> =
  z.object({
    status: z.enum(
      Object.values(OrderStatus) as [OrderStatus, ...OrderStatus[]],
      {
        error: 'Geçersiz sipariş durumu',
      },
    ),
    courier: courierSchema.nullish(),
  }) as z.ZodType<UpdateOrderStatusRequest>;

export const refundChoiceSchema = z.object({
  refundTo: z.enum(['CARD', 'WALLET'], { error: 'İade yöntemi seç' }),
});

/** İptal gövdesi isteğe bağlı (eski uygulama göndermez): iade kartına */
export const cancelSchema = z
  .object({ refundTo: z.enum(['CARD', 'WALLET']).optional() })
  .nullish()
  .transform((v) => ({ refundTo: v?.refundTo ?? ('CARD' as const) }));
