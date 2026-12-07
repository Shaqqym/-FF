"use client";

import { useEffect, useState } from "react";
import {
  PAYMENT_METHOD_LABELS_TR,
  REPORT_PERIOD_LABELS_TR,
  formatTRY,
  type EarningsReport,
  type ReportPeriod,
} from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateKey, today } from "@/lib/format";
import { DateNav } from "./DateNav";
import { usePanel } from "./PanelProvider";

function periodLabel(r: EarningsReport | null, period: ReportPeriod, date: string) {
  if (period === "day") return formatDateKey(date);
  if (!r) return "…";
  if (period === "month") return formatDateKey(r.startDate, { month: "long", year: "numeric" });
  const short: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  return `${formatDateKey(r.startDate, short)} – ${formatDateKey(r.endDate, { ...short, year: "numeric" })}`;
}

/** Kazançlar: teslim edilen siparişlere göre günlük / haftalık / aylık. */
export function Earnings() {
  const { restaurant, version } = usePanel();
  const [period, setPeriod] = useState<ReportPeriod>("day");
  const [date, setDate] = useState(today);
  const [report, setReport] = useState<EarningsReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.earnings(restaurant.id, period, date).then(
      (r) => {
        if (cancelled) return;
        setReport(r);
        setError(null);
      },
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [restaurant.id, period, date, version]);

  const r = report?.period === period ? report : null;

  return (
    <>
      <div className="page-head row">
        <div>
          <h1>Kazançlar</h1>
          <p className="muted">Yalnızca teslim edilen siparişler sayılır.</p>
        </div>
        <div className="tabs">
          {(["day", "week", "month"] as const).map((p) => (
            <button key={p} className={period === p ? "active" : ""} onClick={() => setPeriod(p)}>
              {REPORT_PERIOD_LABELS_TR[p]}
            </button>
          ))}
        </div>
      </div>

      <DateNav value={date} onChange={setDate} period={period} label={periodLabel(r, period, date)} />

      {error ? <p className="error">{error}</p> : null}
      {!r && !error ? <p className="muted">Yükleniyor…</p> : null}

      {r ? (
        <>
          <div className="stats">
            <div className="stat hero">
              <span className="muted small">Toplam kazanç</span>
              <strong>{formatTRY(r.total)}</strong>
            </div>
            <div className="stat">
              <span className="muted small">Teslim edilen sipariş</span>
              <strong>{r.orderCount}</strong>
            </div>
            <div className="stat">
              <span className="muted small">Ortalama sepet</span>
              <strong>{formatTRY(r.averageOrder)}</strong>
            </div>
            <div className="stat">
              <span className="muted small">Ürün satışı / teslimat ücreti</span>
              <strong>
                {formatTRY(r.subtotal)} <span className="muted small">+ {formatTRY(r.deliveryFee)}</span>
              </strong>
            </div>
          </div>

          <section className="card">
            <div className="section-head">
              <h2>{r.period === "day" ? "Saatlere göre kazanç" : "Günlere göre kazanç"}</h2>
              <button className="link" onClick={() => setShowTable((s) => !s)}>
                {showTable ? "Grafiği göster" : "Tablo olarak göster"}
              </button>
            </div>
            {showTable ? <BucketTable report={r} /> : <BarChart report={r} />}
          </section>

          <div className="two-col">
            <section className="card">
              <h2>Ödeme yöntemine göre</h2>
              {r.byPaymentMethod.length === 0 ? <p className="muted">Bu dönemde teslim edilen sipariş yok.</p> : null}
              <ul className="kv">
                {r.byPaymentMethod.map((m) => (
                  <li key={m.method}>
                    <span>
                      {PAYMENT_METHOD_LABELS_TR[m.method]} <span className="muted small">({m.orderCount} sipariş)</span>
                    </span>
                    <strong>{formatTRY(m.total)}</strong>
                  </li>
                ))}
              </ul>
            </section>
            <section className="card">
              <h2>Kapanan diğer siparişler</h2>
              <ul className="kv">
                <li>
                  <span>İptal edilen</span>
                  <strong>{r.cancelledCount}</strong>
                </li>
                <li>
                  <span>Reddedilen</span>
                  <strong>{r.rejectedCount}</strong>
                </li>
              </ul>
            </section>
          </div>
        </>
      ) : null}
    </>
  );
}

function BarChart({ report }: { report: EarningsReport }) {
  const max = Math.max(...report.buckets.map((b) => b.total), 0);
  if (max === 0) return <p className="muted empty">Bu dönemde teslim edilen sipariş yok.</p>;
  // Günlük raporda yalnızca 3 saatte bir, aylıkta 5 günde bir etiket yaz
  const every = report.period === "day" ? 3 : report.period === "month" ? 5 : 1;
  return (
    <div className="chart" role="img" aria-label="Kazanç grafiği">
      <div className="chart-max muted small">{formatTRY(max)}</div>
      <div className="bars">
        {report.buckets.map((b, i) => (
          <div key={b.key} className="bar-slot" tabIndex={0}>
            <div className="bar" style={{ height: `${(b.total / max) * 100}%` }} />
            <div className="bar-tip">
              <strong>{b.label}</strong>
              <span>{formatTRY(b.total)}</span>
              <span className="muted">{b.orderCount} sipariş</span>
            </div>
            <span className="bar-label">{i % every === 0 || report.period === "week" ? b.label : ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BucketTable({ report }: { report: EarningsReport }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>{report.period === "day" ? "Saat" : "Gün"}</th>
            <th className="num">Sipariş</th>
            <th className="num">Kazanç</th>
          </tr>
        </thead>
        <tbody>
          {report.buckets
            .filter((b) => b.orderCount > 0 || report.period !== "day")
            .map((b) => (
              <tr key={b.key}>
                <td>{report.period === "day" ? b.label : formatDateKey(b.key, { day: "numeric", month: "long", weekday: "short" })}</td>
                <td className="num">{b.orderCount}</td>
                <td className="num">{formatTRY(b.total)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
