import {
  type AddRestaurantRequest,
  type ChangePasswordRequest,
  normalizeTrPhone,
  type CustomerLoginRequest,
  type CustomerSignupRequest,
  PASSWORD_MIN_LENGTH,
  type RestaurantLoginRequest,
  type RestaurantSignupRequest,
} from '@uff/shared';
import { z } from 'zod';

const password = z
  .string({ error: 'Şifre gerekli' })
  .min(
    PASSWORD_MIN_LENGTH,
    `Şifre en az ${PASSWORD_MIN_LENGTH} karakter olmalı`,
  )
  .max(100, 'Şifre en fazla 100 karakter olabilir');

/** Cep telefonu ya da sabit hat (0XXX XXX XX XX) */
export function normalizeAnyTrPhone(v: string): string | null {
  const digits = v.replace(/\D/g, '');
  return (
    normalizeTrPhone(v) ??
    (/^0\d{10}$/.test(digits) ? digits : null) ??
    (/^\d{10}$/.test(digits) ? `0${digits}` : null)
  );
}

const newRestaurantFields = {
  restaurantName: z
    .string({ error: 'Restoran adı gerekli' })
    .trim()
    .min(2, 'Restoran adı en az 2 karakter olmalı')
    .max(80),
  address: z
    .string({ error: 'Adres gerekli' })
    .trim()
    .min(10, 'Adresi biraz daha ayrıntılı yazın')
    .max(300),
  restaurantPhone: z
    .string()
    .trim()
    .nullish()
    .transform((v, ctx) => {
      if (!v) return null;
      const phone = normalizeAnyTrPhone(v);
      if (!phone) {
        ctx.addIssue({
          code: 'custom',
          message: 'Restoran telefonu 0XXX XXX XX XX biçiminde olmalı',
        });
        return z.NEVER;
      }
      return phone;
    }),
  cuisines: z
    .array(z.string().trim().min(1).max(30))
    .max(10, 'En fazla 10 mutfak etiketi eklenebilir')
    .optional(),
  acceptTerms: z.literal(true, {
    error: 'Devam etmek için komisyon ve şartları kabul etmelisiniz',
  }),
  termsVersion: z.string({ error: 'Şartlar sürümü eksik' }).min(1),
};

/** Giriş yapmış hesaba yeni restoran ekleme */
export const addRestaurantSchema = z.object(
  newRestaurantFields,
) as unknown as z.ZodType<AddRestaurantRequest>;

export const switchRestaurantSchema = z.object({
  restaurantId: z.string({ error: 'Restoran seçin' }).min(1, 'Restoran seçin'),
});

export const signupSchema = z.object({
  ownerName: z
    .string({ error: 'Ad soyad gerekli' })
    .trim()
    .min(3, 'Ad soyadınızı yazın')
    .max(80),
  ownerPhone: z
    .string({ error: 'Cep telefonu gerekli' })
    .transform((v, ctx) => {
      const phone = normalizeTrPhone(v);
      if (!phone) {
        ctx.addIssue({
          code: 'custom',
          message: 'Cep telefonu 05XX XXX XX XX biçiminde olmalı',
        });
        return z.NEVER;
      }
      return phone;
    }),
  email: z
    .string({ error: 'E-posta gerekli' })
    .trim()
    .toLowerCase()
    .pipe(z.email('Geçerli bir e-posta adresi yazın')),
  password,
  ...newRestaurantFields,
}) as unknown as z.ZodType<RestaurantSignupRequest>;

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ error: 'Mevcut şifre gerekli' })
      .min(1, 'Mevcut şifre gerekli'),
    newPassword: password,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Yeni şifre mevcut şifreyle aynı olamaz',
    path: ['newPassword'],
  }) as unknown as z.ZodType<ChangePasswordRequest>;

export const loginSchema = z.object({
  login: z
    .string({ error: 'E-posta ya da telefon gerekli' })
    .trim()
    .min(1, 'E-posta ya da telefon gerekli'),
  password: z.string({ error: 'Şifre gerekli' }).min(1, 'Şifre gerekli'),
}) as z.ZodType<RestaurantLoginRequest>;

const mobilePhone = z
  .string({ error: 'Cep telefonu gerekli' })
  .transform((v, ctx) => {
    const phone = normalizeTrPhone(v);
    if (!phone) {
      ctx.addIssue({
        code: 'custom',
        message: 'Cep telefonu 05XX XXX XX XX biçiminde olmalı',
      });
      return z.NEVER;
    }
    return phone;
  });

export const customerNameSchema = z
  .string({ error: 'Ad soyad gerekli' })
  .trim()
  .min(2, 'Adınızı yazın')
  .max(80, 'Ad en fazla 80 karakter olabilir');

const emailField = z
  .string({ error: 'E-posta gerekli' })
  .trim()
  .toLowerCase()
  .max(120, 'E-posta çok uzun')
  .pipe(z.email('Geçerli bir e-posta adresi yazın'));

export const customerSignupSchema = z.object({
  name: customerNameSchema,
  phone: mobilePhone,
  // Eski uygulama sürümleri e-posta göndermez; yenilerinde zorunlu
  email: emailField.optional(),
  password,
  acceptKvkk: z.boolean().optional(),
  kvkkVersion: z.string().max(50).optional(),
  referralCode: z.string().trim().max(20).optional(),
}) as unknown as z.ZodType<CustomerSignupRequest>;

export const kvkkAcceptSchema = z.object({
  version: z.string({ error: 'Metin sürümü gerekli' }).min(1).max(50),
});

export const customerLoginSchema = z.object({
  phone: z
    .string({ error: 'Telefon gerekli' })
    .trim()
    .min(1, 'Telefon gerekli'),
  password: z.string({ error: 'Şifre gerekli' }).min(1, 'Şifre gerekli'),
}) as z.ZodType<CustomerLoginRequest>;

export const customerUpdateSchema = z.object({ name: customerNameSchema });

export const customerEmailSchema = z.object({
  email: emailField,
  password: z.string({ error: 'Şifre gerekli' }).min(1, 'Şifre gerekli'),
});

export const customerPhoneSchema = z.object({
  phone: mobilePhone,
  password: z.string({ error: 'Şifre gerekli' }).min(1, 'Şifre gerekli'),
});

export const customerPhoneVerifySchema = z.object({
  phone: mobilePhone,
  code: z
    .string({ error: 'Kod gerekli' })
    .trim()
    .regex(/^\d{6}$/, '6 haneli kodu yaz'),
});

export const customerPreferencesSchema = z
  .object({
    campaignPush: z.boolean(),
    campaignEmail: z.boolean(),
    campaignSms: z.boolean(),
  })
  .partial();

/** Kazançlar kilidini açmak için panel şifresi */
export const unlockEarningsSchema = z.object({
  password: z
    .string({ error: 'Şifre gerekli' })
    .min(1, 'Şifre gerekli')
    .max(100),
});
