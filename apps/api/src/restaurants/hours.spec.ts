import { describe, expect, it } from 'vitest';
import {
  isWithinHours,
  servesArea,
  type OpeningHours,
} from '@uff/shared';

// 2026-12-14 Pazartesi. Türkiye saati = UTC+3
const tr = (day: number, hhmm: string) =>
  new Date(`2026-12-${String(14 + day).padStart(2, '0')}T${hhmm}:00+03:00`);

const week = (h: OpeningHours[number]): OpeningHours =>
  Array.from({ length: 7 }, () => h);

describe('isWithinHours', () => {
  it('gün içi saatler', () => {
    const hours = week({ open: '10:00', close: '22:00' });
    expect(isWithinHours(hours, tr(0, '09:59'))).toBe(false);
    expect(isWithinHours(hours, tr(0, '10:00'))).toBe(true);
    expect(isWithinHours(hours, tr(0, '21:59'))).toBe(true);
    expect(isWithinHours(hours, tr(0, '22:00'))).toBe(false);
  });

  it('gece yarısını geçen saatler ertesi güne taşar', () => {
    const hours: OpeningHours = [
      { open: '18:00', close: '02:00' },
      null,
      null,
      null,
      null,
      null,
      null,
    ];
    expect(isWithinHours(hours, tr(0, '23:30'))).toBe(true);
    expect(isWithinHours(hours, tr(1, '01:30'))).toBe(true); // Salı gecesi
    expect(isWithinHours(hours, tr(1, '02:00'))).toBe(false);
    expect(isWithinHours(hours, tr(1, '19:00'))).toBe(false); // Salı kapalı
  });

  it('Pazar gecesinden Pazartesiye taşar', () => {
    const hours: OpeningHours = [null, null, null, null, null, null, { open: '20:00', close: '01:00' }];
    expect(isWithinHours(hours, tr(0, '00:30'))).toBe(true);
  });
});

describe('servesArea', () => {
  it('boş liste her yere teslim eder', () => {
    expect(servesArea([], null)).toBe(true);
    expect(servesArea(['Fatih Mah.'], 'Fatih Mah.')).toBe(true);
    expect(servesArea(['Fatih Mah.'], 'Zafer Mah.')).toBe(false);
    expect(servesArea(['Fatih Mah.'], undefined)).toBe(false);
  });
});
