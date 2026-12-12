import { addDays, formatTRY, trDateKey, type ReportPeriod } from "@uff/shared";

export const today = () => trDateKey();
export const tl = formatTRY;

export function formatDateKey(
  key: string,
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric", weekday: "long" },
) {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("tr-TR", { ...opts, timeZone: "UTC" });
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  });
}

/** "5 dk önce", "3 sa önce", "2 gün önce" */
export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return "Hiç sipariş yok";
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return "az önce";
  if (m < 60) return `${m} dk önce`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} sa önce`;
  return `${Math.floor(m / 1440)} gün önce`;
}

export const pct = (x: number | null) => (x == null ? "–" : `%${(x * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`);
export const mins = (x: number | null) => (x == null ? "–" : `${Math.round(x)} dk`);

export function periodLabel(period: ReportPeriod, start: string, end: string) {
  if (period === "day") return formatDateKey(start);
  if (period === "month") return formatDateKey(start, { month: "long", year: "numeric" });
  const short: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  return `${formatDateKey(start, short)} – ${formatDateKey(end, { ...short, year: "numeric" })}`;
}

/** Tarih gezgini: önceki/sonraki dönem */
export function shiftDate(date: string, period: ReportPeriod, dir: 1 | -1) {
  if (period === "day") return addDays(date, dir);
  if (period === "week") return addDays(date, 7 * dir);
  const [y, m] = date.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + dir, 1));
  return d.toISOString().slice(0, 10);
}
