"use client";

import { RESTAURANT_PANEL_ACTIONS, type OrderDto } from "@uff/shared";
import { usePanel } from "./PanelProvider";

/** Siparişin bir sonraki adım butonları: Onayla → Yola çıktı → Teslim edildi */
export function OrderActions({ order }: { order: OrderDto }) {
  const { act, busyId } = usePanel();
  const actions = RESTAURANT_PANEL_ACTIONS[order.status];
  if (!actions.length) return null;
  return (
    <div className="actions">
      {actions.map((a) => (
        <button
          key={a.status}
          disabled={busyId === order.id}
          className={a.destructive ? "secondary" : "primary"}
          onClick={(e) => {
            e.stopPropagation();
            if (a.destructive && !confirm(`#${order.code} siparişi için "${a.label}" emin misin?`)) return;
            void act(order, a.status);
          }}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}
