"use client";

import { useState } from "react";
import { BUSY_EXTRA_OPTIONS, type AdminRestaurantRow } from "@uff/shared";
import { api } from "@/lib/api";

const pctText = (n: number) => `%${n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;

/** İşlemi çalıştırır, hata/sonuç mesajını tutar. */
function useAction(onChanged: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  async function run(key: string, fn: () => Promise<unknown>, message: string) {
    setBusy(key);
    setError(null);
    setDone(null);
    try {
      await fn();
      setDone(message);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, done, run };
}

/**
 * Restoran detayında restoran bazında işlemler: siparişe aç/kapat, yoğun mod
 * ve ÜFF komisyon oranı.
 */
export function RestaurantControls({ r, onChanged }: { r: AdminRestaurantRow; onChanged: () => void }) {
  const { busy, error, done, run } = useAction(onChanged);
  const current = r.stats.commissionPercent;
  const [commission, setCommission] = useState(String(current).replace(".", ","));
  // Oran sunucuda değişince kutuyu güncelle
  const [shown, setShown] = useState(current);
  if (shown !== current) {
    setShown(current);
    setCommission(String(current).replace(".", ","));
  }

  if (r.status === "deleted") return null;
  const suspended = r.status === "suspended";
  const parsed = Number(commission.replace(",", ".").trim());
  const commissionValid = commission.trim() !== "" && Number.isFinite(parsed) && parsed >= 0 && parsed <= 50;

  return (
    <section className="card controls">
      <h2>Restoran işlemleri</h2>
      {done ? <p className="notice ok">{done}</p> : null}
      {error ? <p className="error">{error}</p> : null}

      <div className="control-row">
        <div>
          <strong>Sipariş alma</strong>
          <p className="muted small">
            {suspended
              ? "Restoran ÜFF tarafından kapatılmış (askıda). Siparişe açmak için önce aşağıdan yeniden açın."
              : r.isOpen
                ? "Şu an sipariş alıyor."
                : "Şu an siparişe kapalı. Müşteri uygulamasında “Kapalı” görünür."}
            {r.autoOpenClose && !suspended
              ? " Otomatik çalışma saati açık: değişiklik bir sonraki açılış/kapanış saatine kadar geçerli."
              : ""}
          </p>
        </div>
        {r.isOpen ? (
          <button
            className="danger soft"
            disabled={!!busy}
            onClick={() => void run("open", () => api.setOpen(r.id, false), "Restoran siparişe kapatıldı.")}
          >
            {busy === "open" ? "Kapatılıyor…" : "Siparişe kapat"}
          </button>
        ) : (
          <button
            className="primary"
            disabled={!!busy || suspended}
            onClick={() => void run("open", () => api.setOpen(r.id, true), "Restoran siparişe açıldı.")}
          >
            {busy === "open" ? "Açılıyor…" : "Siparişe aç"}
          </button>
        )}
      </div>

      <div className="control-row">
        <div>
          <strong>Yoğun mod</strong>
          <p className="muted small">
            Hazırlık ve teslim süresine eklenir; müşteri uygulamasında görünür.
            {r.busyExtraMinutes ? ` Şu an +${r.busyExtraMinutes} dk.` : " Şu an kapalı."}
          </p>
        </div>
        <div className="seg">
          <button
            className={r.busyExtraMinutes === 0 ? "active" : ""}
            disabled={!!busy}
            onClick={() => void run("busy", () => api.setBusy(r.id, 0), "Yoğun mod kapatıldı.")}
          >
            Kapalı
          </button>
          {BUSY_EXTRA_OPTIONS.map((m) => (
            <button
              key={m}
              className={r.busyExtraMinutes === m ? "active" : ""}
              disabled={!!busy}
              onClick={() => void run("busy", () => api.setBusy(r.id, m), `Yoğun moda alındı: +${m} dk.`)}
            >
              +{m} dk
            </button>
          ))}
        </div>
      </div>

      <div className="control-row">
        <div>
          <strong>ÜFF komisyonu</strong>
          <p className="muted small">
            Şu an {pctText(current)} (ürün tutarı üzerinden, teslimat hariç). Yeni oran bundan sonraki siparişlere
            uygulanır; geçmiş siparişler kendi oranıyla kalır.
          </p>
        </div>
        <form
          className="commission-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!commissionValid) return;
            void run(
              "commission",
              () => api.setCommission(r.id, Math.round(parsed * 100) / 100),
              `Komisyon ${pctText(parsed)} olarak kaydedildi.`,
            );
          }}
        >
          <span>%</span>
          <input
            inputMode="decimal"
            value={commission}
            onChange={(e) => setCommission(e.target.value)}
            aria-label="Komisyon oranı (yüzde)"
          />
          <button className="primary" disabled={!!busy || !commissionValid || parsed === current}>
            {busy === "commission" ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </form>
      </div>
      {!commissionValid && commission.trim() !== "" ? (
        <p className="error small">Komisyon 0 ile 50 arasında olmalı.</p>
      ) : null}
    </section>
  );
}

/** Restoran listesinde satır içi hızlı işlemler: siparişe aç/kapat ve yoğun mod. */
export function QuickActions({ r, onChanged }: { r: AdminRestaurantRow; onChanged: () => void }) {
  const { busy, error, run } = useAction(onChanged);
  if (r.status === "deleted") return null;
  const suspended = r.status === "suspended";
  return (
    <div className="quick">
      <button
        className={r.isOpen ? "danger soft mini" : "outline mini"}
        disabled={!!busy || (suspended && !r.isOpen)}
        title={suspended ? "ÜFF kapattı (askıda)" : undefined}
        onClick={() => void run("open", () => api.setOpen(r.id, !r.isOpen), "")}
      >
        {busy === "open" ? "…" : r.isOpen ? "Siparişe kapat" : "Siparişe aç"}
      </button>
      <select
        className="mini"
        value={r.busyExtraMinutes}
        disabled={!!busy}
        aria-label="Yoğun mod"
        onChange={(e) => void run("busy", () => api.setBusy(r.id, Number(e.target.value)), "")}
      >
        <option value={0}>Yoğun değil</option>
        {[...new Set([...BUSY_EXTRA_OPTIONS, r.busyExtraMinutes])]
          .filter((m) => m > 0)
          .sort((a, b) => a - b)
          .map((m) => (
            <option key={m} value={m}>
              Yoğun +{m} dk
            </option>
          ))}
      </select>
      {error ? <div className="error small">{error}</div> : null}
    </div>
  );
}
