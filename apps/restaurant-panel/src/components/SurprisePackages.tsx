"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_PACKAGE_MAX_PRICES,
  formatCountdown,
  formatTRY,
  isPackageLive,
  PACKAGE_SIZE_INFO,
  PACKAGE_SIZES,
  type PackageSize,
  type SurprisePackageDto,
} from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime, parseTL } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { usePanel } from "./PanelProvider";

const DURATIONS = [
  { minutes: 30, label: "30 dakika" },
  { minutes: 60, label: "1 saat" },
  { minutes: 120, label: "2 saat" },
  { minutes: 180, label: "3 saat" },
  { minutes: 240, label: "4 saat" },
  { minutes: 360, label: "6 saat" },
];

const emptyForm = { size: "MEDIUM" as PackageSize, title: "Sürpriz paket", description: "", originalPrice: "", price: "", quantity: "3", duration: "120" };

/**
 * "Rafta kalmasın": günün sonunda kalan ürünleri indirimli, sınırlı adet ve
 * süreyle satışa koyar. Müşteri uygulamasında "Sürpriz paketler"de görünür.
 */
export function SurprisePackages() {
  const { restaurant } = usePanel();
  const now = useNow(1000);
  const [list, setList] = useState<SurprisePackageDto[] | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [maxPrices, setMaxPrices] = useState<Record<PackageSize, number>>(DEFAULT_PACKAGE_MAX_PRICES);

  useEffect(() => {
    api
      .settings()
      .then((s) => setMaxPrices(s.packageMaxPrices))
      .catch(() => undefined);
  }, []);

  const load = useCallback(() => {
    api
      .packages(restaurant.id)
      .then(setList)
      .catch((e: Error) => setStatus({ ok: false, text: e.message }));
  }, [restaurant.id]);
  useEffect(load, [load]);
  // Satışlar canlı düşsün diye arada bir yenile
  useEffect(() => {
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const field = (key: Exclude<keyof typeof form, "size">) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  const original = parseTL(form.originalPrice);
  const price = parseTL(form.price);
  const sizeInfo = PACKAGE_SIZE_INFO[form.size];
  const maxPrice = maxPrices[form.size];
  const overMax = price !== null && price > maxPrice;
  const discount = original && price && price < original ? Math.round((1 - price / original) * 100) : null;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const quantity = Number(form.quantity);
    if (!original) return setStatus({ ok: false, text: "Ürünlerin normal toplam fiyatını TL olarak yazın" });
    if (!price) return setStatus({ ok: false, text: "Paket fiyatını TL olarak yazın" });
    if (price > maxPrice)
      return setStatus({
        ok: false,
        text: `${sizeInfo.label} (${sizeInfo.portions}) en fazla ${formatTRY(maxPrice)} olabilir`,
      });
    if (price >= original) return setStatus({ ok: false, text: "Paket fiyatı normal fiyattan düşük olmalı" });
    if (!Number.isInteger(quantity) || quantity < 1) return setStatus({ ok: false, text: "Adet en az 1 olmalı" });
    setSaving(true);
    try {
      const created = await api.createPackage(restaurant.id, {
        size: form.size,
        title: form.title.trim(),
        description: form.description.trim() || null,
        originalPrice: original,
        price,
        quantity,
        durationMinutes: Number(form.duration),
      });
      setList((l) => [created, ...(l ?? [])]);
      setForm(emptyForm);
      setStatus({
        ok: true,
        text: restaurant.isOpen
          ? "Paket satışa çıktı. Müşteriler Sürpriz paketler bölümünde görüyor ve hepsine bildirim gönderildi."
          : "Paket oluşturuldu. Restoran kapalı olduğu için müşteriler siparişe açınca görecek.",
      });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function stop(p: SurprisePackageDto) {
    try {
      const updated = await api.cancelPackage(p.id);
      setList((l) => (l ?? []).map((x) => (x.id === p.id ? updated : x)));
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    }
  }

  const live = (list ?? []).filter((p) => isPackageLive(p, now));
  const past = (list ?? []).filter((p) => !isPackageLive(p, now));

  return (
    <>
      <div className="page-head">
        <h1>Rafta kalmasın</h1>
        <p className="muted">
          Gün sonunda kalan ürünleri çöpe gitmeden indirimli satın. Paketler müşteri uygulamasında &quot;Sürpriz
          paketler&quot; olarak, belirlediğiniz adet ve süre boyunca görünür. Paketi açtığınızda tüm müşterilere restoranınızın
          adıyla bildirim gider. Her boyun bir fiyat sınırı vardır.
        </p>
      </div>

      <form className="card settings-form" onSubmit={create}>
        <h2>Yeni sürpriz paket</h2>
        <div className="wide">
          <div className="muted small" style={{ marginBottom: 6 }}>
            Paket boyu
          </div>
          <div className="chips">
            {PACKAGE_SIZES.map((size) => {
              const info = PACKAGE_SIZE_INFO[size];
              return (
                <button
                  key={size}
                  type="button"
                  className={`chip${form.size === size ? " on" : ""}`}
                  onClick={() => setForm((f) => ({ ...f, size }))}
                >
                  {info.icon} {info.label} · {info.portions} · en fazla {formatTRY(maxPrices[size])}
                </button>
              );
            })}
          </div>
        </div>
        <label>
          Paket adı
          <input {...field("title")} maxLength={60} />
        </label>
        <label>
          Normal fiyatı (TL)
          <input {...field("originalPrice")} inputMode="decimal" placeholder="ör. 300" />
        </label>
        <label>
          Paket fiyatı (TL)
          <input {...field("price")} inputMode="decimal" placeholder={`en fazla ${formatTRY(maxPrice)}`} />
          {overMax ? <span className="error small">{sizeInfo.label} için sınır {formatTRY(maxPrice)}</span> : null}
        </label>
        <label className="wide">
          İçinde ne var? (isteğe bağlı)
          <textarea
            {...field("description")}
            rows={2}
            maxLength={300}
            placeholder="ör. Günün kalan pidelerinden 2 adet ve 1 ayran"
          />
        </label>
        <label>
          Adet
          <input {...field("quantity")} inputMode="numeric" />
        </label>
        <label>
          Satış süresi
          <select {...field("duration")}>
            {DURATIONS.map((d) => (
              <option key={d.minutes} value={d.minutes}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <div className="form-actions">
          {discount !== null ? <span className="pill orange">%{discount} indirim</span> : null}
          <button className="primary" disabled={saving || overMax}>
            {saving ? "Kaydediliyor…" : "Satışa çıkar"}
          </button>
        </div>
        {status ? <p className={`wide ${status.ok ? "success" : "error"}`}>{status.text}</p> : null}
      </form>

      <h2 style={{ margin: "8px 0 10px" }}>Satışta</h2>
      {list === null ? (
        <p className="muted">Yükleniyor…</p>
      ) : live.length === 0 ? (
        <p className="muted card">Şu an satışta sürpriz paket yok.</p>
      ) : (
        live.map((p) => (
          <div key={p.id} className="card list-card">
            <div>
              <strong>
                {PACKAGE_SIZE_INFO[p.size ?? "MEDIUM"].icon} {p.title}
              </strong>
              <span className="pill orange">
                {PACKAGE_SIZE_INFO[p.size ?? "MEDIUM"].label} · {PACKAGE_SIZE_INFO[p.size ?? "MEDIUM"].portions}
              </span>
              <span className="pill green">
                {p.remaining}/{p.quantity} kaldı
              </span>
              {p.description ? <div className="muted small">{p.description}</div> : null}
              <div>
                <span className="strike">{formatTRY(p.originalPrice)}</span>
                <strong>{formatTRY(p.price)}</strong>
                <span className="muted small">
                  {" "}
                  · Bitişe {formatCountdown(new Date(p.availableUntil).getTime() - now)}
                </span>
              </div>
            </div>
            <button className="secondary-btn" onClick={() => void stop(p)}>
              Satışı durdur
            </button>
          </div>
        ))
      )}

      {past.length ? (
        <>
          <h2 style={{ margin: "20px 0 10px" }}>Son 7 gün</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Paket</th>
                  <th>Boy</th>
                  <th>Başlangıç</th>
                  <th className="num">Satılan</th>
                  <th className="num">Fiyat</th>
                  <th>Durum</th>
                </tr>
              </thead>
              <tbody>
                {past.map((p) => (
                  <tr key={p.id}>
                    <td>{p.title}</td>
                    <td>{PACKAGE_SIZE_INFO[p.size ?? "MEDIUM"].label}</td>
                    <td>{formatDateTime(p.createdAt)}</td>
                    <td className="num">
                      {p.quantity - p.remaining}/{p.quantity}
                    </td>
                    <td className="num">{formatTRY(p.price)}</td>
                    <td>{p.cancelledAt ? "Durduruldu" : p.remaining === 0 ? "Tükendi" : "Süresi doldu"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </>
  );
}
