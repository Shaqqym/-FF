import { describe, expect, it } from 'vitest';
import { customerSearch } from './admin-customers.service.js';

describe('customerSearch', () => {
  it('boş aramada filtre yok', () => {
    expect(customerSearch('  ')).toBeNull();
  });

  it('telefonu başındaki 0 / 90 olmadan rakamlarla arar', () => {
    const phoneOf = (q: string) =>
      customerSearch(q)!.OR!.find((x) => 'phone' in x)?.phone;
    expect(phoneOf('0532 123 45 67')).toEqual({ contains: '5321234567' });
    expect(phoneOf('+90 532 123 45 67')).toEqual({ contains: '5321234567' });
    expect(phoneOf('Ahmet')).toBeUndefined();
  });

  it('ad ve e-postada büyük/küçük harf duyarsız arar', () => {
    expect(customerSearch('ayşe')!.OR).toContainEqual({
      name: { contains: 'ayşe', mode: 'insensitive' },
    });
  });
});
