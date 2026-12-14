"use client";

import { useEffect, useState } from "react";
import { OrderStatus, RESTAURANT_PANEL_ACTIONS, isPrepaid, normalizeTrPhone, type CourierDto, type OrderDto } from "@uff/shared";
import { api } from "@/lib/api";
import { usePanel } from "./PanelProvider";

/** Siparişin bir sonraki adım butonları: Onayla → Yola çıktı → Teslim edildi */
export function OrderActions({ order }: { order: OrderDto }) {
  const { act, busyId } = usePanel();
  const [picking, setPicking] = useState(false);
  const actions = RESTAURANT_PANEL_ACTIONS[order.status];
  if (!actions.length) return null;
  return (
    <div className="actions" onClick={(e) => e.stopPropagation()}>
      {actions.map((a) => (
        <button
          key={a.status}
          disabled={busyId === order.id}
          className={a.destructive ? "secondary" : "primary"}
          onClick={(e) => {
            e.stopPropagation();
            if (a.status === OrderStatus.ON_THE_WAY) return setPicking(true);
            if (
              a.destructive &&
              !confirm(
                `#${order.code} siparişi için "${a.label}" emin misin?` +
                  (isPrepaid(order) ? "\n\nMüşteri online ödedi, para kartına otomatik iade edilecek." : ""),
              )
            )
              return;
            void act(order, a.status);
          }}
        >
          {a.label}
        </button>
      ))}
      {picking ? (
        <CourierPicker
          order={order}
          onCancel={() => setPicking(false)}
          onPick={(courier) => {
            setPicking(false);
            void act(order, OrderStatus.ON_THE_WAY, courier);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Yola çıkarken kurye seçimi. Müşteri uygulamasında "Kuryeyi ara" butonu
 * seçilen kuryenin numarasını arar. Yeni kurye listeye kaydedilebilir.
 */
function CourierPicker({
  order,
  onPick,
  onCancel,
}: {
  order: OrderDto;
  onPick: (courier: CourierDto | null) => void;
  onCancel: () => void;
}) {
  const { restaurant } = usePanel();
  const [couriers, setCouriers] = useState<CourierDto[] | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.couriers(restaurant.id).then(setCouriers, () => setCouriers([]));
  }, [restaurant.id]);

  async function addAndPick() {
    const p = normalizeTrPhone(phone);
    if (name.trim().length < 2) return setError("Kurye adını yazın");
    if (!p) return setError("Telefon 05XX XXX XX XX biçiminde olmalı");
    const courier = { name: name.trim(), phone: p };
    if (remember) {
      try {
        await api.setCouriers(restaurant.id, [...(couriers ?? []).filter((c) => c.phone !== p), courier]);
      } catch (e) {
        return setError((e as Error).message);
      }
    }
    onPick(courier);
  }

  return (
    <div className="modal-backdrop courier-backdrop" onClick={onCancel}>
      <div className="modal courier-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <div>
            <h2>#{order.code} hangi kuryeyle çıktı?</h2>
            <span className="muted small">Müşteri &quot;Kuryeyi ara&quot; ile bu numarayı arayabilir.</span>
          </div>
          <button className="icon-btn" onClick={onCancel} aria-label="Kapat">
            ✕
          </button>
        </header>
        <div className="modal-body courier-body">
          {couriers === null ? <p className="muted">Yükleniyor…</p> : null}
          {couriers?.map((c) => (
            <button key={c.phone} className="courier-option" onClick={() => onPick(c)}>
              <strong>🛵 {c.name}</strong>
              <span className="muted small">{c.phone}</span>
            </button>
          ))}
          <div className="courier-new">
            <strong>{couriers?.length ? "Başka kurye" : "Kurye ekle"}</strong>
            <div className="row">
              <input placeholder="Ad" value={name} onChange={(e) => setName(e.target.value)} />
              <input placeholder="05XX XXX XX XX" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <label className="check small">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <span>Kurye listeme kaydet</span>
            </label>
            {error ? <p className="error small">{error}</p> : null}
            <button className="primary" onClick={() => void addAndPick()}>
              Bu kuryeyle yola çıkar
            </button>
          </div>
          <button className="link small" onClick={() => onPick(null)}>
            Kurye bilgisi vermeden yola çıkar (müşteri restoranı arar)
          </button>
        </div>
      </div>
    </div>
  );
}
