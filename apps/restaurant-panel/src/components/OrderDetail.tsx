"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { ORDER_STATUS_LABELS_TR, type OrderDto } from "@uff/shared";
import { formatDateTime } from "@/lib/format";
import { OrderActions } from "./OrderActions";
import { usePanel } from "./PanelProvider";
import { Receipt } from "./Receipt";

/** Sipariş detayı: fiş görünümünde içerik + adres, durum butonları ve yazdırma. */
export function OrderDetail({ order, onClose }: { order: OrderDto; onClose: () => void }) {
  const { restaurant } = usePanel();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal" role="dialog" aria-modal="true" aria-label={`Sipariş #${order.code}`} onClick={(e) => e.stopPropagation()}>
          <header className="modal-header">
            <div>
              <h2>Sipariş #{order.code}</h2>
              <span className="muted small">{formatDateTime(order.createdAt)}</span>
            </div>
            <span className={`badge s-${order.status}`}>{ORDER_STATUS_LABELS_TR[order.status]}</span>
            <button className="icon-btn" onClick={onClose} aria-label="Kapat">
              ✕
            </button>
          </header>
          <div className="modal-body">
            <Receipt order={order} restaurant={restaurant} />
          </div>
          <footer className="modal-footer">
            <button className="print-btn" onClick={() => window.print()}>
              🖨️ Fiş yazdır
            </button>
            <a className="call-btn" href={`tel:${order.customerPhone}`}>
              📞 Müşteriyi ara
            </a>
            <OrderActions order={order} />
          </footer>
        </div>
      </div>
      {/* Yazdırma sırasında yalnızca bu kopya görünür (pencere yalnızca tıklamayla, tarayıcıda açılır) */}
      {createPortal(
        <div className="print-root">
          <Receipt order={order} restaurant={restaurant} />
        </div>,
        document.body,
      )}
    </>
  );
}
