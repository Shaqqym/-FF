"use client";

import {
  ORDER_ACTION_LABELS_TR,
  ORDER_STATUS_LABELS_TR,
  OrderStatus,
  PAYMENT_METHOD_LABELS_TR,
  RESTAURANT_STATUS_TRANSITIONS,
  formatTRY,
  type OrderDto,
} from "@uff/shared";

const DESTRUCTIVE: OrderStatus[] = [OrderStatus.REJECTED, OrderStatus.CANCELLED];

function timeAgo(iso: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "az önce";
  if (minutes < 60) return `${minutes} dk önce`;
  return new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

export function OrderCard({
  order,
  now,
  busy,
  fresh,
  onAction,
}: {
  order: OrderDto;
  now: number;
  busy: boolean;
  fresh?: boolean;
  onAction?: (status: OrderStatus) => void;
}) {
  const actions = onAction ? RESTAURANT_STATUS_TRANSITIONS[order.status] : [];
  return (
    <article className={`order ${fresh ? "fresh" : ""}`} data-testid={`order-${order.code}`}>
      <header>
        <strong>#{order.code}</strong>
        <span className="muted">{timeAgo(order.createdAt, now)}</span>
      </header>
      <div className={`badge s-${order.status}`}>{ORDER_STATUS_LABELS_TR[order.status]}</div>
      <ul className="items">
        {order.items.map((i) => (
          <li key={i.id}>
            <span>
              {i.quantity} × {i.name}
            </span>
            <span className="muted">{formatTRY(i.unitPrice * i.quantity)}</span>
          </li>
        ))}
      </ul>
      {order.note ? <p className="note">Not: {order.note}</p> : null}
      <div className="total">
        <span>{PAYMENT_METHOD_LABELS_TR[order.paymentMethod]}</span>
        <strong>{formatTRY(order.total)}</strong>
      </div>
      <div className="customer">
        <div>{order.customerName}</div>
        <a href={`tel:${order.customerPhone}`}>{order.customerPhone}</a>
        <div className="muted">{order.deliveryAddress}</div>
      </div>
      {actions.length ? (
        <div className="actions">
          {actions.map((status) => {
            const destructive = DESTRUCTIVE.includes(status);
            return (
              <button
                key={status}
                disabled={busy}
                className={destructive ? "secondary" : "primary"}
                onClick={() => {
                  if (destructive && !confirm(`#${order.code} siparişi için "${ORDER_ACTION_LABELS_TR[status]}" emin misin?`)) return;
                  onAction?.(status);
                }}
              >
                {ORDER_ACTION_LABELS_TR[status]}
              </button>
            );
          })}
        </div>
      ) : null}
    </article>
  );
}
