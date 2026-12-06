import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

/** İstek gövdesini zod şemasıyla doğrular; ilk hatayı Türkçe mesaj olarak döner. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const issue = result.error.issues[0];
      throw new BadRequestException(issue?.message ?? 'Geçersiz istek');
    }
    return result.data;
  }
}
