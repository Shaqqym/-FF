"use client";

import { REPORT_PERIOD_LABELS_TR, periodRange, type ReportPeriod } from "@uff/shared";
import { shiftDate, today } from "@/lib/format";

export function PeriodBar({
  period,
  date,
  label,
  onPeriod,
  onDate,
}: {
  period: ReportPeriod;
  date: string;
  label: string;
  onPeriod: (p: ReportPeriod) => void;
  onDate: (d: string) => void;
}) {
  const next = shiftDate(date, period, 1);
  const atEnd = periodRange(period, date).endKey > today();
  return (
    <div className="period-bar">
      <div className="tabs">
        {(["day", "week", "month"] as const).map((p) => (
          <button key={p} className={period === p ? "active" : ""} onClick={() => onPeriod(p)}>
            {REPORT_PERIOD_LABELS_TR[p]}
          </button>
        ))}
      </div>
      <div className="date-nav">
        <button onClick={() => onDate(shiftDate(date, period, -1))} aria-label="Önceki">
          ‹
        </button>
        <strong>{label}</strong>
        <button onClick={() => onDate(next > today() ? today() : next)} disabled={atEnd} aria-label="Sonraki">
          ›
        </button>
        {date !== today() ? (
          <button className="link" onClick={() => onDate(today())}>
            Bugün
          </button>
        ) : null}
      </div>
    </div>
  );
}
