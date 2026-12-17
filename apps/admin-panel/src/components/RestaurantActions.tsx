"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AdminRestaurantRow } from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

/** Restoranı kapatma (askıya alma), yeniden açma ve silme. */
export function RestaurantActions({ r, onChanged }: { r: AdminRestaurantRow; onChanged: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [askReason, setAskReason] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await fn();
      setDone(message);
      setAskReason(false);
      setReason("");
      onChanged();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (r.status === "deleted") {
    return (
      <section className="card manage">
        <h2>Yönetim</h2>
        <p className="notice">
          Bu restoran {r.deletedAt ? formatDateTime(r.deletedAt) : ""} tarihinde silindi. Geçmiş siparişleri ve komisyon
          kayıtları raporlarda kalır.
        </p>
      </section>
    );
  }

  const suspended = r.status === "suspended";
  const nameMatches = typed.trim().toLocaleLowerCase("tr") === r.name.trim().toLocaleLowerCase("tr");

  return (
    <section className="card manage">
      <h2>ÜFF kapatma / silme</h2>
      {suspended ? (
        <p className="notice">
          ⛔ Bu restoranı ÜFF kapattı{r.suspendedAt ? ` (${formatDateTime(r.suspendedAt)})` : ""}. Müşteri uygulamasında
          görünmüyor ve sipariş alamıyor.
          {r.suspendReason ? (
            <>
              <br />
              Sebep: {r.suspendReason}
            </>
          ) : null}
        </p>
      ) : (
        <p className="muted small">
          Kapatınca restoran müşteri uygulamasından kalkar ve yeni sipariş alamaz; panelden kendisi de açamaz. Süren
          siparişler tamamlanabilir. İstediğiniz zaman yeniden açabilirsiniz.
        </p>
      )}
      {done ? <p className="notice ok">{done}</p> : null}
      {error ? <p className="error">{error}</p> : null}

      {askReason ? (
        <>
          <textarea
            rows={2}
            maxLength={300}
            placeholder="Sebep (isteğe bağlı, restoran panelinde görünür)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="manage-actions">
            <button
              className="danger"
              disabled={busy}
              onClick={() => void run(() => api.suspend(r.id, reason), "Restoran kapatıldı.")}
            >
              {busy ? "Kapatılıyor…" : "Restoranı kapat"}
            </button>
            <button className="outline" disabled={busy} onClick={() => setAskReason(false)}>
              Vazgeç
            </button>
          </div>
        </>
      ) : (
        <div className="manage-actions">
          {suspended ? (
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void run(
                  () => api.unsuspend(r.id),
                  "Restoran yeniden açıldı. Sipariş almaya başlaması için sahibinin panelden “Siparişe aç” demesi yeterli (otomatik saat açıksa kendiliğinden açılır).",
                )
              }
            >
              {busy ? "Açılıyor…" : "Restoranı yeniden aç"}
            </button>
          ) : (
            <button className="danger soft" disabled={busy} onClick={() => setAskReason(true)}>
              Restoranı kapat
            </button>
          )}
          <button
            className="danger"
            disabled={busy}
            onClick={() => {
              setTyped("");
              setError(null);
              setConfirmDelete(true);
            }}
          >
            Restoranı sil
          </button>
        </div>
      )}

      {confirmDelete ? (
        <div className="modal-back" onClick={() => !busy && setConfirmDelete(false)}>
          <div className="card confirm-box" role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
            <h2>“{r.name}” silinsin mi?</h2>
            <ul>
              <li>Restoran müşteri uygulamasından ve listeden kalkar.</li>
              <li>Restoran paneline bir daha giriş yapılamaz.</li>
              <li>Geçmiş siparişler ve komisyon raporları korunur.</li>
              <li>Bu işlem panelden geri alınamaz.</li>
            </ul>
            {r.activeOrderCount ? (
              <p className="notice">
                Şu an {r.activeOrderCount} süren sipariş var. Önce restoranı kapatın, siparişler bitince silin.
              </p>
            ) : null}
            <label className="small">
              Onaylamak için restoranın adını yazın: <strong>{r.name}</strong>
            </label>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
            {error ? <p className="error">{error}</p> : null}
            <div className="manage-actions">
              <button
                className="danger"
                disabled={busy || !nameMatches}
                onClick={async () => {
                  const ok = await run(() => api.removeRestaurant(r.id, typed), "Restoran silindi.");
                  if (ok) {
                    setConfirmDelete(false);
                    router.push("/");
                  }
                }}
              >
                {busy ? "Siliniyor…" : "Evet, sil"}
              </button>
              <button className="outline" disabled={busy} onClick={() => setConfirmDelete(false)}>
                Vazgeç
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
