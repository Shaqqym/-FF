import { ORDER_STATUS_LABELS_TR, formatTRY, isPrepaid, paymentLabelTR, type OrderDto } from "@uff/shared";
import { BRAND, formatDateTime } from "@/lib/format";

/**
 * Sipariş fişi: ürünler, teslimat adresi ve müşteri bilgisi aynı yerde.
 * Ekranda detay penceresinde görünür; yazdırırken yalnızca bu kısım basılır
 * (80 mm termal yazıcıya uygun).
 */
export function Receipt({
  order,
  restaurant = order.restaurant,
}: {
  order: OrderDto;
  /** Güncel restoran bilgisi (ayarlar sonradan değişmiş olabilir) */
  restaurant?: { name: string; address: string; phone: string | null };
}) {
  return (
    <div className="receipt">
      <div className="r-center">
        <div className="r-brand">{BRAND}</div>
        <div className="r-strong">{restaurant.name}</div>
        <div>{restaurant.address}</div>
        {restaurant.phone ? <div>Tel: {restaurant.phone}</div> : null}
      </div>
      <div className="r-sep" />
      <div className="r-row">
        <span>Sipariş</span>
        <span className="r-strong">#{order.code}</span>
      </div>
      <div className="r-row">
        <span>Tarih</span>
        <span>{formatDateTime(order.createdAt)}</span>
      </div>
      <div className="r-row">
        <span>Durum</span>
        <span>{ORDER_STATUS_LABELS_TR[order.status]}</span>
      </div>
      <div className="r-sep" />
      <div className="r-section-title">Sipariş içeriği</div>
      <table className="r-items">
        <tbody>
          {order.items.map((i) => (
            <tr key={i.id}>
              <td className="r-qty">{i.quantity}×</td>
              <td>
                {i.name}
                {i.quantity > 1 ? <div className="r-unit">{formatTRY(i.unitPrice)} / adet</div> : null}
              </td>
              <td className="r-price">{formatTRY(i.unitPrice * i.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {order.note ? (
        <div className="r-note">
          <span className="r-strong">Not:</span> {order.note}
        </div>
      ) : null}
      <div className="r-sep" />
      <div className="r-row">
        <span>Ara toplam</span>
        <span>{formatTRY(order.subtotal)}</span>
      </div>
      <div className="r-row">
        <span>Teslimat ücreti</span>
        <span>{order.deliveryFee ? formatTRY(order.deliveryFee) : "Ücretsiz"}</span>
      </div>
      {order.campaignDiscount ? (
        <div className="r-row">
          <span>Kampanya{order.campaignTitle ? ` (${order.campaignTitle})` : ""}</span>
          <span>-{formatTRY(order.campaignDiscount)}</span>
        </div>
      ) : null}
      {order.platformDiscount ? (
        <div className="r-row">
          <span>ÜFF kampanyası{order.platformCampaignTitle ? ` (${order.platformCampaignTitle})` : ""}, ÜFF öder</span>
          <span>-{formatTRY(order.platformDiscount)}</span>
        </div>
      ) : null}
      {order.pointsDiscount ? (
        <div className="r-row">
          <span>Puanla ödendi ({order.pointsUsed} puan, ÜFF öder)</span>
          <span>-{formatTRY(order.pointsDiscount)}</span>
        </div>
      ) : null}
      <div className="r-row r-total">
        <span>
          {isPrepaid(order)
            ? "ONLINE ÖDENDİ"
            : order.pointsDiscount || order.campaignDiscount || order.platformDiscount
              ? "KAPIDA ALINACAK"
              : "TOPLAM"}
        </span>
        <span>{formatTRY(order.total)}</span>
      </div>
      <div className="r-row">
        <span>Ödeme</span>
        <span className="r-strong">{paymentLabelTR(order)}</span>
      </div>
      {isPrepaid(order) ? <div className="r-center r-strong">*** KAPIDA ÜCRET ALINMAYACAK ***</div> : null}
      <div className="r-sep" />
      <div className="r-section-title">Teslimat adresi</div>
      <div className="r-strong">{order.customerName}</div>
      <div>{order.customerPhone}</div>
      <div className="r-address">{order.deliveryAddress}</div>
      <div className="r-sep" />
      <div className="r-center small">Afiyet olsun!</div>
    </div>
  );
}
