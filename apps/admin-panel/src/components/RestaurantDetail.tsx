"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  isDateKey,
  ORDER_STATUS_LABELS_TR,
  paymentLabelTR,
  WEEKDAY_LABELS_TR,
  type AdminRestaurantDetail,
  type ReportPeriod,
} from "@uff/shared";
import { api } from "@/lib/api";
import { ago, formatDateKey, formatDateTime, periodLabel, tl, today } from "@/lib/format";
import { OpenBadge, Rating } from "./Badges";
import { Kpis } from "./Kpis";
import { PeriodBar } from "./PeriodBar";
import { RestaurantActions } from "./RestaurantActions";
import { RestaurantControls } from "./RestaurantControls";

/** Tek restoranın ayrıntısı: kazanç grafiği, performans, son siparişler. */
export function RestaurantDetail() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const p = params.get("period");
  const [period, setPeriod] = useState<ReportPeriod>(p === "week" || p === "month" ? p : "day");
  const [date, setDate] = useState(() => {
    const d = params.get("date");
    return isDateKey(d) ? d : today();
  });
  const [data, setData] = useState<AdminRestaurantDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api.restaurant(id, period, date).then(
      (r) => {
        if (cancelled) return;
        setData(r);
        setError(null);
      },
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [id, period, date, reload]);

  if (!id) return <p className="error">Restoran seçilmedi.</p>;
  const d = data?.earnings.period === period ? data : null;
  const r = data?.restaurant;

  return (
    <>
      <Link href="/" className="back">
        ‹ Tüm restoranlar
      </Link>
      {r ? (
        <div className="page-head">
          <div>
            <h1>{r.name}</h1>
            <p className="muted small">
              {r.city} · {r.address}
            </p>
          </div>
          <div className="head-actions">
            {r.status !== "deleted" ? (
              <Link href={`/menu-ice-aktar?id=${encodeURIComponent(r.id)}`} className="button-link">
                Menü içe aktar
              </Link>
            ) : null}
            <OpenBadge r={r} />
          </div>
        </div>
      ) : null}

      <PeriodBar
        period={period}
        date={date}
        label={d ? periodLabel(period, d.earnings.startDate, d.earnings.endDate) : "…"}
        onPeriod={setPeriod}
        onDate={setDate}
      />

      {error ? <p className="error">{error}</p> : null}
      {!d && !error ? <p className="muted">Yükleniyor…</p> : null}

      {r ? <RestaurantControls r={r} onChanged={() => setReload((x) => x + 1)} /> : null}

      {d && r ? (
        <>
          <Kpis s={r.stats} />

          <section className="card">
            <h2>Ciro ({period === "day" ? "saat saat" : "gün gün"})</h2>
            <Bars buckets={d.earnings.buckets} />
          </section>

          <div className="grid2">
            <section className="card">
              <h2>Aktiflik</h2>
              <dl className="facts">
                <dt>Durum</dt>
                <dd>
                  {r.status === "deleted" ? "Silindi · " : r.status === "suspended" ? "ÜFF kapattı · " : ""}
                  {r.isOpen ? "Açık" : "Kapalı"}
                  {r.autoOpenClose ? " (çalışma saatine göre otomatik)" : " (elle)"}
                </dd>
                <dt>Son sipariş</dt>
                <dd>{r.lastOrderAt ? `${formatDateTime(r.lastOrderAt)} (${ago(r.lastOrderAt)})` : "Hiç sipariş yok"}</dd>
                <dt>Aktif sipariş</dt>
                <dd>{r.activeOrderCount}</dd>
                <dt>Menüdeki ürün</dt>
                <dd>{r.menuItemCount}</dd>
                <dt>Puan</dt>
                <dd>
                  <Rating r={r} />
                </dd>
                <dt>Kayıt tarihi</dt>
                <dd>{formatDateTime(r.createdAt)}</dd>
              </dl>
              <h3>Çalışma saatleri</h3>
              {r.openingHours ? (
                <ul className="hours">
                  {r.openingHours.map((h, i) => (
                    <li key={i}>
                      <span>{WEEKDAY_LABELS_TR[i]}</span>
                      <span>{h ? `${h.open} - ${h.close}` : "Kapalı"}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">Restoran çalışma saati girmemiş.</p>
              )}
            </section>

            <section className="card">
              <h2>İletişim</h2>
              <dl className="facts">
                <dt>Yetkili</dt>
                <dd>{r.ownerName ?? "–"}</dd>
                <dt>Yetkili telefonu</dt>
                <dd>{r.ownerPhone ? <a href={`tel:${r.ownerPhone}`}>{r.ownerPhone}</a> : "–"}</dd>
                <dt>E-posta</dt>
                <dd>{r.ownerEmail ?? "–"}</dd>
                <dt>Restoran telefonu</dt>
                <dd>{r.phone ? <a href={`tel:${r.phone}`}>{r.phone}</a> : "–"}</dd>
              </dl>
              <h3>Son yorumlar</h3>
              {d.reviews.length ? (
                <ul className="reviews">
                  {d.reviews.map((v) => (
                    <li key={v.id}>
                      <strong>★ {v.restaurantRating}</strong> <span className="muted small">lezzet {v.orderRating} · {formatDateTime(v.createdAt)}</span>
                      {v.comment ? <p>{v.comment}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">Henüz yorum yok.</p>
              )}
            </section>
          </div>

          <RestaurantActions r={r} onChanged={() => setReload((x) => x + 1)} />

          <section className="card">
            <h2>Son 20 sipariş</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Tarih</th>
                    <th>Müşteri</th>
                    <th>Durum</th>
                    <th>Ödeme</th>
                    <th className="num">Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {d.recentOrders.map((o) => (
                    <tr key={o.id}>
                      <td>#{o.code}</td>
                      <td className="small">{formatDateTime(o.createdAt)}</td>
                      <td>
                        {o.customerName}
                        {o.deliveryArea ? <div className="muted small">{o.deliveryArea}</div> : null}
                      </td>
                      <td>
                        <span className={`status s-${o.status.toLowerCase()}`}>{ORDER_STATUS_LABELS_TR[o.status]}</span>
                      </td>
                      <td className="small">{paymentLabelTR(o)}</td>
                      <td className="num">{tl(o.total)}</td>
                    </tr>
                  ))}
                  {d.recentOrders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="muted center">
                        Henüz sipariş yok.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </>
  );
}

/** Tek seri sütun grafiği; üzerine gelince tutar ve sipariş sayısı. */
function Bars({ buckets }: { buckets: AdminRestaurantDetail["earnings"]["buckets"] }) {
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const empty = buckets.every((b) => b.total === 0);
  return (
    <div className="bars-wrap">
      {empty ? <p className="muted small">Bu dönemde teslim edilen sipariş yok.</p> : null}
      <div className="bars" role="img" aria-label="Dönem içindeki ciro">
        {buckets.map((b) => (
          <div key={b.key} className="bar-col">
            <div className="bar-hit">
              <div className="bar" style={{ height: `${(b.total / max) * 100}%` }} />
              <div className="tip">
                <strong>{tl(b.total)}</strong>
                <span>
                  {b.label}
                  {b.key.length === 10 ? ` · ${formatDateKey(b.key, { day: "numeric", month: "short" })}` : ""} · {b.orderCount} sipariş
                </span>
              </div>
            </div>
            <span className="bar-label">{b.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
