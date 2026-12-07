import { trDateKey } from "@uff/shared";

export const BRAND = "ÜFF'LETEN";

/** "12,50" / "12.5" / "12" → kuruş. Geçersizse null. */
export function parseTL(input: string): number | null {
  const cleaned = input.trim().replace(/\s|₺|TL/gi, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

/** Kuruş → "12,50" (para birimi olmadan, form alanı için) */
export function kurusToInput(kurus: number): string {
  return (kurus / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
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

/** "2026-12-07" → "7 Aralık 2026 Pazartesi" */
export function formatDateKey(key: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric", weekday: "long" }) {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("tr-TR", { ...opts, timeZone: "UTC" });
}

export function timeAgo(iso: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "az önce";
  if (minutes < 60) return `${minutes} dk önce`;
  return formatTime(iso);
}

export const today = () => trDateKey();
