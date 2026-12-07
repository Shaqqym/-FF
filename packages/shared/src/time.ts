/**
 * Türkiye saati (UTC+3, yaz saati uygulaması yok). Günlük/haftalık/aylık
 * raporlar ve "bugünün siparişleri" bu saate göre hesaplanır.
 */
const TR_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ReportPeriod = 'day' | 'week' | 'month';

export const REPORT_PERIOD_LABELS_TR: Record<ReportPeriod, string> = {
  day: 'Günlük',
  week: 'Haftalık',
  month: 'Aylık',
};

/** Bir anın Türkiye takvimindeki günü: "YYYY-MM-DD" */
export function trDateKey(at: Date | string | number = Date.now()): string {
  return new Date(new Date(at).getTime() + TR_OFFSET_MS).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" geçerli bir tarih mi */
export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

/** Türkiye saatiyle o günün 00:00'ı (UTC Date olarak) */
export function trDayStart(dateKey: string): Date {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) - TR_OFFSET_MS);
}

/** "YYYY-MM-DD" + gün */
export function addDays(dateKey: string, days: number): string {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export interface PeriodRange {
  /** Dönemin ilk günü (YYYY-MM-DD) */
  startKey: string;
  /** Dönemden sonraki ilk gün (YYYY-MM-DD, hariç) */
  endKey: string;
  start: Date;
  end: Date;
}

/** Verilen günü içeren gün / hafta (Pazartesi başlar) / ay */
export function periodRange(period: ReportPeriod, dateKey: string): PeriodRange {
  let startKey: string;
  let endKey: string;
  if (period === 'day') {
    startKey = dateKey;
    endKey = addDays(dateKey, 1);
  } else if (period === 'week') {
    const weekday = (new Date(`${dateKey}T00:00:00Z`).getUTCDay() + 6) % 7; // Pazartesi = 0
    startKey = addDays(dateKey, -weekday);
    endKey = addDays(startKey, 7);
  } else {
    const [y, m] = dateKey.split('-').map(Number) as [number, number];
    startKey = `${y}-${String(m).padStart(2, '0')}-01`;
    endKey = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  }
  return { startKey, endKey, start: trDayStart(startKey), end: trDayStart(endKey) };
}

/** Bir anın Türkiye saatindeki saati (0-23) */
export function trHour(at: Date | string): number {
  return new Date(new Date(at).getTime() + TR_OFFSET_MS).getUTCHours();
}
