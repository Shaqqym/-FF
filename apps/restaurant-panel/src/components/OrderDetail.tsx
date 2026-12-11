"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { createPortal } from "react-dom";
import { ORDER_STATUS_LABELS_TR, type OrderDto } from "@uff/shared";
import { formatDateTime } from "@/lib/format";
import { OrderActions } from "./OrderActions";
import { usePanel } from "./PanelProvider";
import { Receipt } from "./Receipt";

/** Sipariş detayı: fiş görünümünde içerik + adres, durum butonları ve yazdırma. */
export function OrderDetail({ order, onClose }: { order: OrderDto; onClose: () => void }) {
  const { restaurant } = usePanel();
  const [blocking, setBlocking] = useState(false);
  const [reason, setReason] = useState("");
  const [blockMsg, setBlockMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function block() {
    try {
      await api.block(restaurant.id, order.id, reason.trim() || null);
      setBlocking(false);
      setBlockMsg({ ok: true, text: `${order.customerName} engellendi. Ayarlar > Engellenen müşteriler'den kaldırabilirsin.` });
    } catch (e) {
      setBlockMsg({ ok: false, text: (e as Error).message });
    }
  }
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
            {order.courierName ? (
              <a className="call-btn wide" href={`tel:${order.courierPhone}`}>
                🛵 Kurye: {order.courierName} · {order.courierPhone}
              </a>
            ) : null}
            <OrderActions order={order} />
            {blocking ? (
              <div className="block-box wide">
                <strong>{order.customerName} ({order.customerPhone}) engellensin mi?</strong>
                <span className="muted small">Engellenen müşteri restoranına yeni sipariş veremez.</span>
                <input
                  placeholder="Sebep (isteğe bağlı, ör. sahte sipariş)"
                  value={reason}
                  maxLength={200}
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="row">
                  <button className="secondary" onClick={() => setBlocking(false)}>
                    Vazgeç
                  </button>
                  <button className="danger" onClick={() => void block()}>
                    Engelle
                  </button>
                </div>
              </div>
            ) : (
              <button className="link small block-link wide" onClick={() => setBlocking(true)}>
                🚫 Bu müşteriyi engelle
              </button>
            )}
            {blockMsg ? <p className={`${blockMsg.ok ? "success" : "error"} small wide`}>{blockMsg.text}</p> : null}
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
