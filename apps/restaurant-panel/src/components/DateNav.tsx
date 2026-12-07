"use client";

import { addDays, periodRange, type ReportPeriod } from "@uff/shared";
import { today } from "@/lib/format";

/** ‹ tarih › seçici: bir önceki / sonraki gün, hafta ya da ay */
export function DateNav({
  value,
  onChange,
  label,
  period = "day",
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  period?: ReportPeriod;
}) {
  const shift = (dir: 1 | -1) => {
    if (period === "month") {
      const [y, m] = value.split("-").map(Number) as [number, number];
      return new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10);
    }
    return addDays(value, dir * (period === "week" ? 7 : 1));
  };
  const t = today();
  const next = shift(1);
  const nextDisabled = periodRange(period, next).startKey > t;
  const isCurrent = periodRange(period, value).startKey === periodRange(period, t).startKey;
  return (
    <div className="date-nav">
      <button onClick={() => onChange(shift(-1))} aria-label="Önceki">
        ‹
      </button>
      <span className="date-label">{label}</span>
      <button onClick={() => onChange(next)} disabled={nextDisabled} aria-label="Sonraki">
        ›
      </button>
      {!isCurrent ? (
        <button className="link" onClick={() => onChange(t)}>
          Bugüne dön
        </button>
      ) : null}
    </div>
  );
}
