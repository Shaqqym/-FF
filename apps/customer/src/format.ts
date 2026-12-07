/** Sipariş zamanı: bugün ise "14:05", değilse "7 Ara 14:05" (Türkiye saati) */
export function formatOrderTime(iso: string): string {
  const d = new Date(iso);
  const opts = { timeZone: 'Europe/Istanbul' } as const;
  const time = d.toLocaleTimeString('tr-TR', { ...opts, hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => x.toLocaleDateString('tr-TR', opts);
  if (day(d) === day(new Date())) return time;
  const date = d.toLocaleDateString('tr-TR', { ...opts, day: 'numeric', month: 'short' });
  return `${date} ${time}`;
}
