import type { IntegrationKeyInput } from '@uff/shared';
import { z } from 'zod';

const name = z
  .string({ error: 'Program adı gerekli' })
  .trim()
  .min(2, 'Program adını yazın (ör. API Merkezi)')
  .max(60, 'Program adı en fazla 60 karakter');
const webhookUrl = z.string().trim().max(500, 'Webhook adresi çok uzun').nullish();

export const createKeySchema: z.ZodType<IntegrationKeyInput> = z.object({
  name,
  webhookUrl,
  sharePhone: z.boolean().optional(),
}) as z.ZodType<IntegrationKeyInput>;

export const updateKeySchema: z.ZodType<Partial<IntegrationKeyInput>> = z.object({
  name: name.optional(),
  webhookUrl,
  sharePhone: z.boolean().optional(),
}) as z.ZodType<Partial<IntegrationKeyInput>>;

export const setOpenSchema = z.object({
  isOpen: z.boolean({ error: 'isOpen true ya da false olmalı' }),
});
