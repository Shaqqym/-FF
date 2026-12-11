"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_OPENING_HOURS,
  DELIVERY_AREA_GROUPS,
  WEEKDAY_LABELS_TR,
  isTimeText,
  isWithinHours,
  normalizeTrPhone,
  type CourierDto,
  type CustomerBlockDto,
  type OpeningHours,
} from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { usePanel } from "./PanelProvider";

type Status = { ok: boolean; text: string } | null;

function StatusText({ status }: { status: Status }) {
  return status ? <span className={status.ok ? "success" : "error"}>{status.text}</span> : null;
}

/** Sipariş verilebilecek mahalleler / ilçeler */
export function DeliveryAreasCard() {
  const { restaurant, setRestaurant } = usePanel();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(restaurant.deliveryAreas));
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState<Status>(null);
  const [saving, setSaving] = useState(false);

  const toggle = (area: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(area)) next.delete(area);
      else next.add(area);
      return next;
    });

  async function save() {
    setSaving(true);
    setStatus(null);
    try {
      setRestaurant(await api.updateSettings(restaurant.id, { deliveryAreas: [...selected] }));
      setStatus({ ok: true, text: "Kaydedildi" });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  const q = filter.trim().toLocaleLowerCase("tr-TR");

  return (
    <section className="card">
      <h2>Teslimat bölgeleri</h2>
      <p className="muted small">
        Müşteriler yalnızca seçtiğin mahallelerden sipariş verebilir. Hiçbirini seçmezsen her yerden sipariş alırsın.
        {selected.size ? ` Seçili: ${selected.size} bölge.` : " Şu an: her yere teslimat."}
      </p>
      <input
        className="area-filter"
        placeholder="Mahalle ara…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {DELIVERY_AREA_GROUPS.map((g) => {
        const areas = g.areas.filter((a) => !q || a.toLocaleLowerCase("tr-TR").includes(q));
        if (!areas.length) return null;
        const allOn = areas.every((a) => selected.has(a));
        return (
          <div key={g.label} className="area-group">
            <div className="area-group-head">
              <strong>{g.label}</strong>
              <button
                type="button"
                className="link small"
                onClick={() =>
                  setSelected((s) => {
                    const next = new Set(s);
                    for (const a of areas) {
                      if (allOn) next.delete(a);
                      else next.add(a);
                    }
                    return next;
                  })
                }
              >
                {allOn ? "Hepsini kaldır" : "Hepsini seç"}
              </button>
            </div>
            <div className="chips">
              {areas.map((a) => (
                <button
                  type="button"
                  key={a}
                  className={`chip ${selected.has(a) ? "on" : ""}`}
                  onClick={() => toggle(a)}
                  aria-pressed={selected.has(a)}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <div className="form-actions">
        <StatusText status={status} />
        <button className="primary" onClick={() => void save()} disabled={saving}>
          {saving ? "Kaydediliyor…" : "Bölgeleri kaydet"}
        </button>
      </div>
    </section>
  );
}

/** Çalışma saatleri ve otomatik açılıp kapanma (Türkiye saati) */
export function OpeningHoursCard() {
  const { restaurant, setRestaurant } = usePanel();
  const [hours, setHours] = useState<OpeningHours>(() => restaurant.openingHours ?? DEFAULT_OPENING_HOURS);
  const [auto, setAuto] = useState(restaurant.autoOpenClose);
  const [status, setStatus] = useState<Status>(null);
  const [saving, setSaving] = useState(false);

  const setDay = (i: number, value: OpeningHours[number]) =>
    setHours((h) => h.map((d, j) => (j === i ? value : d)));

  async function save() {
    for (const [i, d] of hours.entries()) {
      if (!d) continue;
      if (!isTimeText(d.open) || !isTimeText(d.close))
        return setStatus({ ok: false, text: `${WEEKDAY_LABELS_TR[i]}: saatleri SS:DD biçiminde yazın, ör. 10:00` });
      if (d.open === d.close)
        return setStatus({ ok: false, text: `${WEEKDAY_LABELS_TR[i]}: açılış ve kapanış aynı olamaz` });
    }
    setSaving(true);
    setStatus(null);
    try {
      const updated = await api.updateSettings(restaurant.id, { openingHours: hours, autoOpenClose: auto });
      setRestaurant(updated);
      setStatus({
        ok: true,
        text: auto ? `Kaydedildi. Restoran şu an ${updated.isOpen ? "açık" : "kapalı"}.` : "Kaydedildi",
      });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  const nowOpen = isWithinHours(hours);

  return (
    <section className="card">
      <h2>Çalışma saatleri</h2>
      <p className="muted small">
        Türkiye saati. Kapanış açılıştan önceyse (ör. 18:00 - 02:00) gece yarısını geçer. Şu anki saate göre{" "}
        {nowOpen ? "açık olmalı" : "kapalı olmalı"}.
      </p>
      <div className="hours">
        {WEEKDAY_LABELS_TR.map((label, i) => {
          const d = hours[i] ?? null;
          return (
            <div key={label} className="hours-row">
              <strong>{label}</strong>
              <label className="check small">
                <input
                  type="checkbox"
                  checked={!!d}
                  onChange={(e) => setDay(i, e.target.checked ? (hours[(i + 6) % 7] ?? { open: "10:00", close: "22:00" }) : null)}
                />
                <span>{d ? "Açık" : "Kapalı"}</span>
              </label>
              {d ? (
                <>
                  <input type="time" value={d.open} onChange={(e) => setDay(i, { ...d, open: e.target.value })} />
                  <span className="muted">-</span>
                  <input type="time" value={d.close} onChange={(e) => setDay(i, { ...d, close: e.target.value })} />
                </>
              ) : (
                <span className="muted small hours-closed">Bütün gün kapalı</span>
              )}
            </div>
          );
        })}
      </div>
      <label className="check">
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
        <span>
          Bu saatlerde restoranı otomatik aç ve kapat
          <span className="muted small block">
            Açılış saatinde sipariş almaya başlar, kapanış saatinde kapanır. Arada elle açıp kapatırsan bir sonraki
            açılış/kapanış saatine kadar senin seçimin geçerli olur.
          </span>
        </span>
      </label>
      <div className="form-actions">
        <StatusText status={status} />
        <button className="primary" onClick={() => void save()} disabled={saving}>
          {saving ? "Kaydediliyor…" : "Saatleri kaydet"}
        </button>
      </div>
    </section>
  );
}

/** Kurye listesi: yola çıkarken seçilir, müşteri "Kuryeyi ara" ile arar */
export function CouriersCard() {
  const { restaurant } = usePanel();
  const [couriers, setCouriers] = useState<CourierDto[] | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<Status>(null);

  useEffect(() => {
    api.couriers(restaurant.id).then(setCouriers, (e: Error) => setStatus({ ok: false, text: e.message }));
  }, [restaurant.id]);

  async function save(next: CourierDto[], text: string) {
    setStatus(null);
    try {
      setCouriers(await api.setCouriers(restaurant.id, next));
      setStatus({ ok: true, text });
      return true;
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
      return false;
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const p = normalizeTrPhone(phone);
    if (name.trim().length < 2) return setStatus({ ok: false, text: "Kurye adını yazın" });
    if (!p) return setStatus({ ok: false, text: "Telefon 05XX XXX XX XX biçiminde olmalı" });
    const list = (couriers ?? []).filter((c) => c.phone !== p);
    if (await save([...list, { name: name.trim(), phone: p }], "Kurye eklendi")) {
      setName("");
      setPhone("");
    }
  }

  return (
    <section className="card">
      <h2>Kuryeler</h2>
      <p className="muted small">
        Siparişi &quot;Yola çıktı&quot; yaparken kuryeyi seçersin; müşteri uygulamada &quot;Kuryeyi ara&quot; ile ona ulaşır.
      </p>
      <ul className="simple-list">
        {couriers?.map((c) => (
          <li key={c.phone}>
            <span>
              🛵 <strong>{c.name}</strong> <span className="muted">{c.phone}</span>
            </span>
            <button
              className="link danger small"
              onClick={() => void save(couriers.filter((x) => x.phone !== c.phone), "Kurye silindi")}
            >
              Sil
            </button>
          </li>
        ))}
        {couriers && !couriers.length ? <li className="muted small">Henüz kurye eklenmedi.</li> : null}
      </ul>
      <form className="inline-form" onSubmit={add}>
        <input placeholder="Kurye adı" value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="05XX XXX XX XX" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button className="primary">Ekle</button>
      </form>
      <StatusText status={status} />
    </section>
  );
}

/** Engellenen müşteriler (sipariş detayındaki "Bu müşteriyi engelle" ile eklenir) */
export function BlockedCustomersCard() {
  const { restaurant } = usePanel();
  const [blocks, setBlocks] = useState<CustomerBlockDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.blocks(restaurant.id).then(setBlocks, (e: Error) => setError(e.message));
  }, [restaurant.id]);

  async function unblock(id: string) {
    try {
      await api.unblock(restaurant.id, id);
      setBlocks((b) => b?.filter((x) => x.id !== id) ?? null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section className="card">
      <h2>Engellenen müşteriler</h2>
      <p className="muted small">
        Spam ya da sahte sipariş veren müşteriyi, siparişinin detayında &quot;🚫 Bu müşteriyi engelle&quot; ile
        engelleyebilirsin. Engellenen müşteri restoranına sipariş veremez.
      </p>
      <ul className="simple-list">
        {blocks?.map((b) => (
          <li key={b.id}>
            <span>
              <strong>{b.customerName}</strong> <span className="muted">{b.customerPhone}</span>
              <span className="muted small block">
                {formatDateTime(b.createdAt)}
                {b.reason ? ` · ${b.reason}` : ""}
              </span>
            </span>
            <button className="link small" onClick={() => void unblock(b.id)}>
              Engeli kaldır
            </button>
          </li>
        ))}
        {blocks && !blocks.length ? <li className="muted small">Engellenen müşteri yok.</li> : null}
      </ul>
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
