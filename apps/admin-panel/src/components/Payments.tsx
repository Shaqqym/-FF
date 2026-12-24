"use client";

import { useState } from "react";
import type { AdminPaymentsSummary } from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime, tl } from "@/lib/format";

/** Online kart ödemeleri: para tek ÜFF hesabında (iyzico) toplanır. */
export function Payments({
  p,
  label,
  onChanged,
}: {
  p: AdminPaymentsSummary;
  label: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function retry(orderId: string) {
    setBusy(orderId);
    setMsg(null);
    try {
      const r = await api.retryRefund(orderId);
      setMsg({ ok: r.ok, text: r.message });
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card">
      <h2>
        Online ödemeler{" "}
        <span className="muted small">
          {p.enabled
            ? `${p.provider ?? ""}${p.sandbox ? " · TEST ortamı (gerçek para çekilmez)" : " · canlı"}`
            : "· kapalı"}
        </span>
      </h2>
      {!p.enabled ? (
        <p className="muted small">
          Online kartla ödeme kapalı. Açmak için API servisine IYZICO_API_KEY ve IYZICO_SECRET_KEY ekleyin.
        </p>
      ) : (
        <div className="pay-stats">
          <div>
            <span className="muted small">Alınan ({label})</span>
            <div>
              <strong>{tl(p.paidTotal)}</strong> <span className="muted small">{p.paidCount} ödeme</span>
            </div>
          </div>
          <div>
            <span className="muted small">İade edilen ({label})</span>
            <div>
              <strong>{tl(p.refundedTotal)}</strong> <span className="muted small">{p.refundedCount} iade</span>
            </div>
          </div>
          <div>
            <span className="muted small">ÜFFpara olarak iade, eski ({label})</span>
            <div>
              <strong>{tl(p.walletRefundedTotal ?? 0)}</strong>{" "}
              <span className="muted small">
                {p.walletRefundedCount ?? 0} iade
                {p.refundPendingCount ? ` · ${p.refundPendingCount} karta iade bekliyor` : ""}
              </span>
            </div>
          </div>
          <div>
            <span className="muted small">Şu an ödeme sayfasında</span>
            <div>
              <strong>{p.awaitingCount}</strong> <span className="muted small">sipariş</span>
            </div>
          </div>
        </div>
      )}
      {msg ? <p className={`notice ${msg.ok ? "ok" : ""}`}>{msg.text}</p> : null}
      {p.refundFailed.length ? (
        <>
          <p className="notice">
            {p.refundFailed.length} siparişin iadesi yapılamadı. Tekrar deneyin; olmazsa iyzico panelinden elle iade
            edin.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>No</th>
                  <th>Tarih</th>
                  <th>Restoran</th>
                  <th>Müşteri</th>
                  <th className="num">Tutar</th>
                  <th>Hata</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {p.refundFailed.map((o) => (
                  <tr key={o.orderId}>
                    <td>
                      <strong>#{o.code}</strong>
                    </td>
                    <td className="small">{formatDateTime(o.createdAt)}</td>
                    <td>{o.restaurantName}</td>
                    <td className="small">
                      {o.customerName}
                      <div className="muted">{o.customerPhone}</div>
                    </td>
                    <td className="num">{tl(o.total)}</td>
                    <td className="small">{o.error ?? "-"}</td>
                    <td>
                      <button className="outline" disabled={busy === o.orderId} onClick={() => void retry(o.orderId)}>
                        {busy === o.orderId ? "Deneniyor…" : "İadeyi tekrar dene"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
