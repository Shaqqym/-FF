import type { AdminRestaurantStats } from "@uff/shared";
import { mins, pct, tl } from "@/lib/format";

/** Dönem özet kartları (platform ya da tek restoran) */
export function Kpis({ s, extra }: { s: AdminRestaurantStats; extra?: React.ReactNode }) {
  const door = s.payments.cash.total + s.payments.cardOnDelivery.total;
  const doorCount = s.payments.cash.orderCount + s.payments.cardOnDelivery.orderCount;
  return (
    <div className="kpis">
      <div className="kpi hero">
        <span>Toplam ciro</span>
        <strong>{tl(s.revenue)}</strong>
        <small>{s.deliveredCount} teslim edilen sipariş · ort. {tl(s.averageOrder)}</small>
      </div>
      <div className="kpi commission">
        <span>ÜFF komisyonu (%{s.commissionPercent.toLocaleString("tr-TR")})</span>
        <strong>{tl(s.commission)}</strong>
        <small>Ürün tutarı {tl(s.subtotal)} üzerinden</small>
      </div>
      <div className="kpi">
        <span>Online ödeme</span>
        <strong>{tl(s.payments.online.total)}</strong>
        <small>{s.payments.online.orderCount} sipariş</small>
      </div>
      <div className="kpi">
        <span>Kapıda ödeme</span>
        <strong>{tl(door)}</strong>
        <small>
          {doorCount} sipariş · nakit {tl(s.payments.cash.total)} · kart {tl(s.payments.cardOnDelivery.total)}
        </small>
      </div>
      <div className="kpi">
        <span>Gelen sipariş</span>
        <strong>{s.orderCount}</strong>
        <small>
          {s.cancelledCount} iptal · {s.rejectedCount} ret · iptal oranı {pct(s.cancelRate)}
        </small>
      </div>
      <div className="kpi">
        <span>Ort. hazırlık / teslim</span>
        <strong>
          {mins(s.avgPrepMinutes)} / {mins(s.avgDeliveryMinutes)}
        </strong>
        <small>Hazırlanıyor→Yolda · Sipariş→Teslim</small>
      </div>
      {extra}
    </div>
  );
}
