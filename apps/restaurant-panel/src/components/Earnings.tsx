"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  EARNINGS_LOCKED_MESSAGE,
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

/**
 * Kazançlar sayfası panel şifresiyle açılır. Kilit sunucuda tutulur: şifre
 * doğrulanınca bu oturum kısa süreliğine (15 dk) açık kalır; sayfadan çıkınca
 * ya da restoran değişince yeniden kilitlenir.
 */
export function Earnings() {
  const { restaurant } = usePanel();
  // Kilit durumu açık restoran için tutulur (restoran değişince yeniden sorulur)
  const [access, setAccess] = useState<{ id: string; unlocked: boolean } | null>(null);
  const unlocked = access?.id === restaurant.id ? access.unlocked : null;
  const setUnlocked = useCallback((v: boolean) => setAccess({ id: restaurant.id, unlocked: v }), [restaurant.id]);
  const unlockedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api.earningsAccess().then(
      (a) => !cancelled && setUnlocked(!!a.unlockedUntil),
      () => !cancelled && setUnlocked(false),
    );
    return () => {
      cancelled = true;
    };
  }, [setUnlocked]);

  useEffect(() => {
    unlockedRef.current = !!unlocked;
  }, [unlocked]);

  // Sayfadan çıkınca kilitle: Kazançlar'a her girişte şifre sorulur
  useEffect(
    () => () => {
      if (unlockedRef.current) void api.lockEarnings().catch(() => undefined);
    },
    [],
  );

  const onLocked = useCallback(() => setUnlocked(false), [setUnlocked]);
  const onLock = useCallback(() => {
    void api.lockEarnings().catch(() => undefined);
    setUnlocked(false);
  }, [setUnlocked]);

  if (unlocked === null) return <p className="muted">Yükleniyor…</p>;
  if (!unlocked) return <EarningsLock onUnlocked={() => setUnlocked(true)} />;
  return (
    <EarningsReportView onLocked={onLocked} onLock={onLock} />
  );
}

/** Şifre ekranı */
function EarningsLock({ onUnlocked }: { onUnlocked: () => void }) {
  const { owner } = usePanel();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <div className="page-head">
        <h1>Kazançlar</h1>
        <p className="muted">Kazanç bilgileri şifreyle korunur.</p>
      </div>
      <form
        className="card earnings-lock"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!password || busy) return;
          setBusy(true);
          setError(null);
          try {
            await api.unlockEarnings(password);
            setPassword("");
            onUnlocked();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="lock-icon" aria-hidden>
          🔒
        </div>
        <h2>Panel şifrenizi girin</h2>
        <p className="muted small">
          Kazançları görmek için {owner.email ?? owner.phone} hesabının giriş
          şifresini tekrar yazın. Sayfadan çıkınca yeniden kilitlenir.
        </p>
        {/* Tarayıcının şifre yöneticisi için gizli kullanıcı adı */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={owner.email ?? owner.phone}
          readOnly
          hidden
        />
        <input
          type="password"
          autoComplete="current-password"
          placeholder="Şifre"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
        />
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" className="primary" disabled={!password || busy}>
          {busy ? "Kontrol ediliyor…" : "Kazançları göster"}
        </button>
      </form>
    </>
  );
}

/** Kazançlar: teslim edilen siparişlere göre günlük / haftalık / aylık. */
function EarningsReportView({ onLocked, onLock }: { onLocked: () => void; onLock: () => void }) {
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
      (e: Error) => {
        if (cancelled) return;
        // Süre dolduysa şifre ekranına dön
        if (e.message === EARNINGS_LOCKED_MESSAGE) onLocked();
        else setError(e.message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [restaurant.id, period, date, version, onLocked]);

  const r = report?.period === period ? report : null;

  return (
    <>
      <div className="page-head row">
        <div>
          <h1>Kazançlar</h1>
          <p className="muted">
            Yalnızca teslim edilen siparişler sayılır.{" "}
            <button type="button" className="link" onClick={onLock}>
              🔒 Kilitle
            </button>
          </p>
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
