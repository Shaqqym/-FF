"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  SUPPORT_CATEGORY_LABELS_TR,
  SUPPORT_STATUS_LABELS_TR,
  type AdminPasswordResetDto,
  type SupportStatus,
  type SupportTicketDto,
} from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

const FILTERS: { value: SupportStatus | "ALL"; label: string }[] = [
  { value: "OPEN", label: "Yanıt bekleyen" },
  { value: "ANSWERED", label: "Yanıtlanan" },
  { value: "CLOSED", label: "Kapanan" },
  { value: "ALL", label: "Hepsi" },
];

/** Yardım merkezi talepleri + SMS yokken bekleyen şifre sıfırlama kodları. */
export function Support() {
  const [filter, setFilter] = useState<SupportStatus | "ALL">("OPEN");
  const [tickets, setTickets] = useState<SupportTicketDto[] | null>(null);
  const [resets, setResets] = useState<AdminPasswordResetDto[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .tickets(filter)
      .then((list) => {
        setTickets(list);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
    api
      .passwordResets()
      .then(setResets)
      .catch(() => undefined);
  }, [filter]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const replace = (t: SupportTicketDto) => setTickets((l) => (l ?? []).map((x) => (x.id === t.id ? t : x)));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Destek</h1>
          <p className="muted small">
            Müşterilerin yardım merkezinden yazdığı şikayet ve talepler. Yanıtınız müşteriye bildirim olarak gider ve
            uygulamada talebin altında görünür.
          </p>
        </div>
      </div>

      {resets.length ? (
        <section className="card">
          <h2>Şifre sıfırlama talepleri</h2>
          <p className="muted small">
            SMS altyapısı bağlı olmadığı için kodlar burada görünür. Kişiyi kayıtlı telefonundan arayıp kodu sözlü
            iletin; kod 15 dakika geçerlidir. Kodu yalnızca numaranın sahibine söyleyin.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Hesap</th>
                  <th>Kişi</th>
                  <th>Telefon</th>
                  <th>Kod</th>
                  <th>İstendi</th>
                  <th>Son geçerlilik</th>
                </tr>
              </thead>
              <tbody>
                {resets.map((r) => (
                  <tr key={r.id}>
                    <td>{r.account === "restaurant" ? `Restoran · ${r.restaurantName ?? ""}` : "Müşteri"}</td>
                    <td>{r.name ?? "-"}</td>
                    <td>
                      <a href={`tel:${r.phone}`}>{r.phone}</a>
                    </td>
                    <td className="strong">{r.code ?? "SMS ile gönderildi"}</td>
                    <td>{formatDateTime(r.createdAt)}</td>
                    <td>{formatDateTime(r.expiresAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <div className="toolbar">
        <div className="tabs small-tabs">
          {FILTERS.map((f) => (
            <button key={f.value} className={filter === f.value ? "active" : ""} onClick={() => {
                if (f.value === filter) return;
                setTickets(null);
                setFilter(f.value);
              }}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error ? <div className="notice">{error}</div> : null}
      {tickets === null ? (
        <p className="muted">Yükleniyor…</p>
      ) : tickets.length === 0 ? (
        <p className="card muted">Bu listede talep yok.</p>
      ) : (
        tickets.map((t) => <TicketCard key={t.id} t={t} onChanged={replace} />)
      )}
    </>
  );
}

function TicketCard({ t, onChanged }: { t: SupportTicketDto; onChanged: (t: SupportTicketDto) => void }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<SupportTicketDto>) {
    setBusy(true);
    setError(null);
    try {
      onChanged(await fn());
      setReply("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>
        #{t.code} · {SUPPORT_CATEGORY_LABELS_TR[t.category]}{" "}
        <span className="muted small">
          {SUPPORT_STATUS_LABELS_TR[t.status]} · {formatDateTime(t.createdAt)}
        </span>
      </h2>
      <p className="muted small">
        {t.customer ? (
          <>
            <Link href={`/musteri?id=${encodeURIComponent(t.customer.id)}`}>{t.customer.name ?? "İsimsiz müşteri"}</Link> ·{" "}
            <a href={`tel:${t.customer.phone}`}>{t.customer.phone}</a>
          </>
        ) : null}
        {t.order ? ` · Sipariş #${t.order.code} (${t.order.restaurantName})` : ""}
      </p>
      <p style={{ whiteSpace: "pre-wrap", margin: "8px 0" }}>{t.message}</p>
      {t.reply ? (
        <div className="notice ok">
          <strong>Yanıtınız:</strong> {t.reply}
          {t.repliedAt ? <span className="small"> · {formatDateTime(t.repliedAt)}</span> : null}
        </div>
      ) : null}
      {t.status !== "CLOSED" ? (
        <div className="manage">
          <textarea
            rows={2}
            maxLength={1000}
            placeholder={t.reply ? "Yeni yanıt yazın (öncekinin yerine geçer)" : "Müşteriye yanıtınız"}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
          <div className="manage-actions">
            <button
              className="primary"
              disabled={busy || reply.trim().length < 2}
              onClick={() => void run(() => api.replyTicket(t.id, reply.trim()))}
            >
              Yanıtla
            </button>
            <button className="outline" disabled={busy} onClick={() => void run(() => api.closeTicket(t.id))}>
              Talebi kapat
            </button>
          </div>
        </div>
      ) : null}
      {error ? <div className="notice">{error}</div> : null}
    </section>
  );
}
