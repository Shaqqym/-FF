"use client";

import { ORDER_STATUS_LABELS_TR, formatTRY, isPrepaid, paymentLabelTR, type OrderDto } from "@uff/shared";
import { timeAgo } from "@/lib/format";
import { OrderActions } from "./OrderActions";
import { usePanel } from "./PanelProvider";

/** Panodaki sipariş kartı. Tıklayınca detay ve fiş açılır. */
export function OrderCard({ order, now, actions = true }: { order: OrderDto; now: number; actions?: boolean }) {
  const { openOrder, freshIds } = usePanel();
  const itemCount = order.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <article
      className={`order ${freshIds.has(order.id) ? "fresh" : ""}`}
      data-testid={`order-${order.code}`}
      role="button"
      tabIndex={0}
      onClick={() => openOrder(order)}
      onKeyDown={(e) => {
        if (e.key === "Enter") openOrder(order);
      }}
    >
      <header>
        <strong>#{order.code}</strong>
        <span className="muted">{timeAgo(order.createdAt, now)}</span>
      </header>
      <div className={`badge s-${order.status}`}>{ORDER_STATUS_LABELS_TR[order.status]}</div>
      <ul className="items">
        {order.items.slice(0, 4).map((i) => (
          <li key={i.id}>
            <span>
              {i.quantity} × {i.name}
            </span>
          </li>
        ))}
        {order.items.length > 4 ? <li className="muted">+{order.items.length - 4} ürün daha</li> : null}
      </ul>
      {order.note ? <p className="note">Not: {order.note}</p> : null}
      <div className="address-line">📍 {order.deliveryAddress}</div>
      <div className="total">
        <span className="muted">
          {itemCount} ürün ·{" "}
          {isPrepaid(order) ? <strong className="paid-tag">{paymentLabelTR(order)}</strong> : paymentLabelTR(order)}
        </span>
        <strong>{formatTRY(order.total)}</strong>
      </div>
      <div className="card-footer">
        <span className="link small">Detay ve fiş →</span>
      </div>
      {actions ? <OrderActions order={order} /> : null}
    </article>
  );
}
