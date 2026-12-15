import {
  isDeliveryArea,
  PACKAGE_SIZES,
  PASSWORD_MIN_LENGTH,
  SUPPORT_CATEGORY_LABELS_TR,
  type AddressInput,
  type ForgotPasswordRequest,
  type PlatformSettingsInput,
  type PushTokenRequest,
  type ResetPasswordRequest,
  type SupportCategory,
  type SupportTicketInput,
} from '@uff/shared';
import { z } from 'zod';

export const addressSchema = z.object({
  label: z
    .string({ error: 'Adres adı gerekli' })
    .trim()
    .min(1, 'Adrese bir ad ver (Ev, İş…)')
    .max(30, 'Adres adı en fazla 30 karakter olabilir'),
  area: z
    .string({ error: 'Mahalle seç' })
    .refine((a) => isDeliveryArea(a), 'Listeden bir mahalle seç'),
  address: z
    .string({ error: 'Açık adres gerekli' })
    .trim()
    .min(10, 'Açık adresi biraz daha ayrıntılı yaz')
    .max(300, 'Adres en fazla 300 karakter olabilir'),
}) as z.ZodType<AddressInput>;

export const pushTokenSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^Expo(nent)?PushToken\[.+\]$/, 'Geçersiz bildirim anahtarı')
    .max(200),
  platform: z.enum(['android', 'ios', 'web']).optional(),
}) as z.ZodType<PushTokenRequest>;

const account = z.enum(['customer', 'restaurant'], { error: 'Hesap türü geçersiz' });
const login = z.string({ error: 'Telefon ya da e-posta gerekli' }).trim().min(3).max(120);

export const forgotSchema = z.object({ login, account }) as z.ZodType<ForgotPasswordRequest>;

export const resetSchema = z.object({
  login,
  account,
  code: z
    .string({ error: 'Kodu yaz' })
    .trim()
    .regex(/^\d{6}$/, 'Kod 6 haneli olmalı'),
  newPassword: z
    .string({ error: 'Yeni şifre gerekli' })
    .min(PASSWORD_MIN_LENGTH, `Şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı`)
    .max(100, 'Şifre en fazla 100 karakter olabilir'),
}) as z.ZodType<ResetPasswordRequest>;

export const supportSchema = z.object({
  category: z.enum(
    Object.keys(SUPPORT_CATEGORY_LABELS_TR) as [SupportCategory, ...SupportCategory[]],
    { error: 'Konu seç' },
  ),
  message: z
    .string({ error: 'Mesajını yaz' })
    .trim()
    .min(10, 'Sorununu biraz daha ayrıntılı yaz (en az 10 karakter)')
    .max(1500, 'Mesaj en fazla 1500 karakter olabilir'),
  orderId: z.string().max(40).nullish(),
}) as z.ZodType<SupportTicketInput>;

export const supportReplySchema = z.object({
  reply: z.string({ error: 'Yanıt yaz' }).trim().min(2, 'Yanıt yaz').max(1500),
});

const kurus = z.number().int().min(100, 'Fiyat tavanı en az 1 TL olmalı').max(10_000_000);

export const settingsSchema = z.object({
  freeDelivery: z.boolean().optional(),
  packageMaxPrices: z
    .object(Object.fromEntries(PACKAGE_SIZES.map((s) => [s, kurus.optional()])))
    .optional(),
}) as unknown as z.ZodType<PlatformSettingsInput>;
