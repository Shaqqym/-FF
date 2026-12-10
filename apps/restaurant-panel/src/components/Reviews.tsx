"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReviewDto, ReviewsPage } from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { usePanel } from "./PanelProvider";
import { Stars } from "./Stars";

type Filter = "all" | "unanswered" | "low";

/** Müşteri puanları ve yorumları; restoran yorumlara cevap yazar. */
export function Reviews() {
  const { restaurant } = usePanel();
  const [page, setPage] = useState<ReviewsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(() => {
    api
      .reviews(restaurant.id)
      .then(setPage)
      .catch((e: Error) => setError(e.message));
  }, [restaurant.id]);

  useEffect(load, [load]);

  const update = (r: ReviewDto) =>
    setPage((p) => (p ? { ...p, reviews: p.reviews.map((x) => (x.id === r.id ? r : x)) } : p));

  const reviews = (page?.reviews ?? []).filter((r) =>
    filter === "unanswered" ? !r.reply : filter === "low" ? r.restaurantRating <= 3 || r.orderRating <= 3 : true,
  );
  const unanswered = (page?.reviews ?? []).filter((r) => !r.reply).length;

  return (
    <>
      <div className="page-head">
        <h1>Yorumlar ve puanlar</h1>
        <p className="muted">
          Müşteriler teslim aldıkları siparişi ve restoranı puanlar. Cevabınız müşteri uygulamasında yorumun altında
          görünür.
        </p>
      </div>
      {error ? <p className="error banner">{error}</p> : null}
      {!page ? (
        <p className="muted">Yükleniyor…</p>
      ) : (
        <>
          <section className="card rating-hero">
            <div>
              <div className="big">{page.summary.count ? page.summary.average.toLocaleString("tr-TR") : "–"}</div>
              <Stars value={page.summary.average} label="Restoran puanı" />
              <div className="muted small">{page.summary.count} değerlendirme</div>
            </div>
            <div>
              <div className="muted small">Sipariş (lezzet) puanı</div>
              <strong style={{ fontSize: "1.4rem" }}>
                {page.summary.count ? page.summary.orderAverage.toLocaleString("tr-TR") : "–"}
              </strong>
            </div>
            <div className="dist">
              {[5, 4, 3, 2, 1].map((s) => {
                const n = page.summary.distribution[s - 1] ?? 0;
                const pct = page.summary.count ? (n / page.summary.count) * 100 : 0;
                return (
                  <div key={s} className="dist-row">
                    <span>{s} ★</span>
                    <div className="dist-bar">
                      <span style={{ width: `${pct}%` }} />
                    </div>
                    <span className="muted">{n}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="tabs">
            <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>
              Tümü
            </button>
            <button className={filter === "unanswered" ? "active" : ""} onClick={() => setFilter("unanswered")}>
              Cevaplanmamış ({unanswered})
            </button>
            <button className={filter === "low" ? "active" : ""} onClick={() => setFilter("low")}>
              3 yıldız ve altı
            </button>
          </div>

          {reviews.length === 0 ? (
            <p className="muted">
              {page.reviews.length ? "Bu filtreye uyan yorum yok." : "Henüz değerlendirme yok. Teslim edilen siparişlerden sonra müşteriler puan verebilir."}
            </p>
          ) : (
            reviews.map((r) => <ReviewCard key={r.id} review={r} onChange={update} />)
          )}
        </>
      )}
    </>
  );
}

function ReviewCard({ review, onChange }: { review: ReviewDto; onChange: (r: ReviewDto) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(review.reply ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.reply(review.id, text));
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      onChange(await api.removeReply(review.id));
      setText("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card review">
      <header>
        <div>
          <strong>{review.customerName}</strong>{" "}
          <span className="muted small">
            · {formatDateTime(review.createdAt)}
            {review.orderCode ? ` · #${review.orderCode}` : ""}
          </span>
        </div>
        <div className="small">
          Restoran <Stars value={review.restaurantRating} /> · Sipariş <Stars value={review.orderRating} />
        </div>
      </header>
      {review.orderItems?.length ? <div className="muted small">{review.orderItems.join(", ")}</div> : null}
      {review.comment ? <p>{review.comment}</p> : <p className="muted small">Yorum yazılmadı, yalnızca puan verildi.</p>}

      {review.reply && !editing ? (
        <div className="reply">
          <div className="small">
            <strong>Cevabınız</strong>{" "}
            <button className="link small" onClick={() => setEditing(true)}>
              Düzenle
            </button>{" "}
            ·{" "}
            <button className="link danger small" onClick={() => void remove()} disabled={busy}>
              Sil
            </button>
          </div>
          <p>{review.reply}</p>
        </div>
      ) : editing || !review.reply ? (
        editing ? (
          <div className="reply-form">
            <textarea
              rows={3}
              value={text}
              maxLength={600}
              onChange={(e) => setText(e.target.value)}
              placeholder="ör. Güzel yorumunuz için teşekkür ederiz, afiyet olsun!"
              autoFocus
            />
            <div className="form-actions">
              <button className="primary" onClick={() => void save()} disabled={busy || text.trim().length < 2}>
                {busy ? "Kaydediliyor…" : "Cevabı yayınla"}
              </button>
              <button className="link" onClick={() => setEditing(false)}>
                Vazgeç
              </button>
              {error ? <span className="error">{error}</span> : null}
            </div>
          </div>
        ) : (
          <div>
            <button className="link" onClick={() => setEditing(true)}>
              Cevap yaz
            </button>
          </div>
        )
      ) : null}
    </article>
  );
}
