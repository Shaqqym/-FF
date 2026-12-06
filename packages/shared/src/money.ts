/** Tutarlar her yerde kuruş cinsinden tam sayı olarak tutulur. */
export type Kurus = number;

const tryFormatter = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
});

export function formatTRY(amount: Kurus): string {
  return tryFormatter.format(amount / 100);
}
