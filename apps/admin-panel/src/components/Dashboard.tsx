"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { AdminOverview, AdminRestaurantRow, ReportPeriod } from "@uff/shared";
import { api } from "@/lib/api";
import { ago, formatDateTime, mins, pct, periodLabel, tl, today } from "@/lib/format";
import { OpenBadge, Rating } from "./Badges";
import { Kpis } from "./Kpis";
import { Payments } from "./Payments";
import { PeriodBar } from "./PeriodBar";
import { QuickActions } from "./RestaurantControls";

type SortKey =
  | "name"
  | "orders"
  | "revenue"
  | "online"
  | "door"
  | "commission"
  | "cancel"
  | "prep"
  | "rating"
  | "last";

const door = (r: AdminRestaurantRow) => r.stats.payments.cash.total + r.stats.payments.cardOnDelivery.total;

const sortValue: Record<SortKey, (r: AdminRestaurantRow) => number | string> = {
  name: (r) => r.name.toLocaleLowerCase("tr"),
  orders: (r) => r.stats.orderCount,
  revenue: (r) => r.stats.revenue,
  online: (r) => r.stats.payments.online.total,
  door,
  commission: (r) => r.stats.commission,
  cancel: (r) => r.stats.cancelRate ?? -1,
  prep: (r) => r.stats.avgPrepMinutes ?? -1,
  rating: (r) => r.rating.average ?? -1,
  last: (r) => r.lastOrderAt ?? "",
};

const REFRESH_MS = 60_000;

/** Ana ekran: platform özeti + tüm restoranlar tablosu */
export function Dashboard() {
  const [period, setPeriod] = useState<ReportPeriod>("day");
  const [date, setDate] = useState(today);
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "open" | "closed" | "suspended">("all");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "revenue", desc: true });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.overview(period, date).then(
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
  }, [period, date, tick]);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLocaleLowerCase("tr");
    const list = data.restaurants.filter(
      (r) =>
        (filter === "all" ||
          (filter === "suspended" ? r.status !== "active" : r.status === "active" && (filter === "open") === r.isOpen)) &&
        (!q || `${r.name} ${r.city} ${r.ownerName ?? ""} ${r.ownerPhone ?? ""}`.toLocaleLowerCase("tr").includes(q)),
    );
    const f = sortValue[sort.key];
    return list.sort((a, b) => {
      const x = f(a);
      const y = f(b);
      const c = x < y ? -1 : x > y ? 1 : 0;
      return sort.desc ? -c : c;
    });
  }, [data, query, filter, sort]);

  const th = (key: SortKey, label: string, cls = "num") => (
    <th
      className={`${cls} sortable ${sort.key === key ? "sorted" : ""}`}
      onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
    >
      {label}
      {sort.key === key ? (sort.desc ? " ↓" : " ↑") : ""}
    </th>
  );

  const d = data?.period === period ? data : null;
  const label = d ? periodLabel(period, d.startDate, d.endDate) : "…";

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Restoranlar</h1>
          <p className="muted small">
            Kazanç yalnızca teslim edilen siparişlerden, Türkiye saatine göre.
            {d ? ` Son güncelleme ${formatDateTime(d.generatedAt)} (her dakika yenilenir).` : ""}
          </p>
        </div>
      </div>

      <PeriodBar period={period} date={date} label={label} onPeriod={setPeriod} onDate={setDate} />

      {error ? <p className="error">{error}</p> : null}
      {!d && !error ? <p className="muted">Yükleniyor…</p> : null}

      {d ? (
        <>
          <Kpis
            s={d.totals}
            extra={
              <div className="kpi">
                <span>Restoranlar</span>
                <strong>
                  {d.totals.openCount} / {d.totals.restaurantCount} açık
                </strong>
                <small>
                  Şu an {d.totals.activeOrderCount} aktif sipariş · {d.totals.restaurantsWithOrders} restoran sipariş aldı
                  {d.totals.suspendedCount ? ` · ${d.totals.suspendedCount} restoranı ÜFF kapattı` : ""}
                </small>
              </div>
            }
          />

          {d.payments ? <Payments p={d.payments} label={label} onChanged={() => setTick((x) => x + 1)} /> : null}

          <div className="toolbar">
            <input
              type="search"
              placeholder="Restoran, şehir, yetkili ara…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="tabs small-tabs">
              {(
                [
                  ["all", "Hepsi"],
                  ["open", "Açık"],
                  ["closed", "Kapalı"],
                  ["suspended", "ÜFF kapattı / silindi"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} className={filter === k ? "active" : ""} onClick={() => setFilter(k)}>
                  {l}
                </button>
              ))}
            </div>
            <span className="muted small">{rows.length} restoran</span>
          </div>

          <div className="table-wrap card">
            <table>
              <thead>
                <tr>
                  {th("name", "Restoran", "")}
                  <th>Durum</th>
                  {th("last", "Son sipariş", "")}
                  {th("orders", "Sipariş")}
                  {th("revenue", "Ciro")}
                  {th("online", "Online")}
                  {th("door", "Kapıda")}
                  {th("commission", "Komisyon")}
                  {th("cancel", "İptal %")}
                  {th("prep", "Hazırlık")}
                  {th("rating", "Puan")}
                  <th>İşlem</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.status === "deleted" ? "dim" : ""}>
                    <td>
                      <Link href={`/restoran?id=${encodeURIComponent(r.id)}&period=${period}&date=${date}`} className="rest-link">
                        {r.name}
                      </Link>
                      <div className="muted small">
                        {r.city}
                        {r.todayHours ? ` · ${r.todayHours}` : " · saat girilmemiş"}
                      </div>
                    </td>
                    <td>
                      <OpenBadge r={r} />
                      {r.activeOrderCount ? <div className="small">{r.activeOrderCount} aktif sipariş</div> : null}
                    </td>
                    <td className="small">{ago(r.lastOrderAt)}</td>
                    <td className="num">
                      {r.stats.orderCount}
                      <div className="muted small">{r.stats.deliveredCount} teslim</div>
                    </td>
                    <td className="num strong">{tl(r.stats.revenue)}</td>
                    <td className="num">{tl(r.stats.payments.online.total)}</td>
                    <td className="num">{tl(door(r))}</td>
                    <td className="num commission-ink">
                      {tl(r.stats.commission)}
                      <div className="muted small">%{r.stats.commissionPercent.toLocaleString("tr-TR")}</div>
                    </td>
                    <td className={`num ${(r.stats.cancelRate ?? 0) >= 0.15 ? "bad" : ""}`}>{pct(r.stats.cancelRate)}</td>
                    <td className="num">{mins(r.stats.avgPrepMinutes)}</td>
                    <td className="num">
                      <Rating r={r} />
                    </td>
                    <td>
                      <QuickActions r={r} onChanged={() => setTick((x) => x + 1)} />
                      {r.status !== "deleted" ? (
                        <Link
                          href={`/restoran?id=${encodeURIComponent(r.id)}&period=${period}&date=${date}`}
                          className="small"
                        >
                          Komisyon, kapatma →
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="muted center">
                      Restoran bulunamadı.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </>
  );
}
