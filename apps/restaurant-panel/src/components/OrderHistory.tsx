"use client";

import { useEffect, useState } from "react";
import {
  ORDER_STATUS_LABELS_TR,
  OrderStatus,
  PAYMENT_METHOD_LABELS_TR,
  formatTRY,
  type OrderDto,
} from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateKey, formatTime, today } from "@/lib/format";
import { DateNav } from "./DateNav";
import { usePanel } from "./PanelProvider";

type Filter = "all" | "delivered" | "cancelled";

/** Günlük geçmiş siparişler: seçilen günde verilmiş ve kapanmış siparişler. */
export function OrderHistory() {
  const { restaurant, openOrder, version } = usePanel();
  const [date, setDate] = useState(today);
  const [orders, setOrders] = useState<OrderDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let cancelled = false;
    api.history(restaurant.id, date).then(
      (list) => {
        if (cancelled) return;
        setOrders(list);
        setError(null);
      },
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [restaurant.id, date, version]);

  const delivered = orders?.filter((o) => o.status === OrderStatus.DELIVERED) ?? [];
  const shown =
    orders?.filter((o) =>
      filter === "all" ? true : filter === "delivered" ? o.status === OrderStatus.DELIVERED : o.status !== OrderStatus.DELIVERED,
    ) ?? [];

  return (
    <>
      <div className="page-head row">
        <div>
          <h1>Geçmiş siparişler</h1>
          <p className="muted">Teslim edilen, iptal edilen ve reddedilen siparişler. Satıra tıklayınca fiş açılır.</p>
        </div>
        <DateNav value={date} onChange={(d) => { setOrders(null); setDate(d); }} label={formatDateKey(date)} />
      </div>

      <div className="stats">
        <div className="stat">
          <span className="muted small">Teslim edilen</span>
          <strong>{delivered.length}</strong>
        </div>
        <div className="stat">
          <span className="muted small">Teslim edilenlerin tutarı</span>
          <strong>{formatTRY(delivered.reduce((s, o) => s + o.total, 0))}</strong>
        </div>
        <div className="stat">
          <span className="muted small">İptal / red</span>
          <strong>{(orders?.length ?? 0) - delivered.length}</strong>
        </div>
      </div>

      <div className="tabs">
        {(
          [
            ["all", "Tümü"],
            ["delivered", "Teslim edildi"],
            ["cancelled", "İptal / red"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={filter === k ? "active" : ""} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      {error ? <p className="error">{error}</p> : null}
      {!orders && !error ? <p className="muted">Yükleniyor…</p> : null}
      {orders && shown.length === 0 ? <p className="muted empty">Bu gün için sipariş yok.</p> : null}

      {shown.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Saat</th>
                <th>Sipariş</th>
                <th>Müşteri ve adres</th>
                <th>İçerik</th>
                <th>Ödeme</th>
                <th className="num">Tutar</th>
                <th>Durum</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.id} className="clickable" onClick={() => openOrder(o)}>
                  <td>{formatTime(o.createdAt)}</td>
                  <td>
                    <strong>#{o.code}</strong>
                  </td>
                  <td>
                    <div>{o.customerName}</div>
                    <div className="muted small">{o.deliveryAddress}</div>
                  </td>
                  <td className="small">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</td>
                  <td className="small">{PAYMENT_METHOD_LABELS_TR[o.paymentMethod]}</td>
                  <td className="num">
                    <strong>{formatTRY(o.total)}</strong>
                  </td>
                  <td>
                    <span className={`badge s-${o.status}`}>{ORDER_STATUS_LABELS_TR[o.status]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}
