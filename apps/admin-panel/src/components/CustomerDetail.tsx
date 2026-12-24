"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ORDER_STATUS_LABELS_TR,
  REFERRAL_REWARD_POINTS,
  paymentLabelTR,
  type AdminCustomerDetail,
  type AdminCustomerReferral,
} from "@uff/shared";
import { api } from "@/lib/api";
import { ago, formatDateTime, tl } from "@/lib/format";

/** Tek müşterinin bilgileri, adresleri ve siparişleri. */
export function CustomerDetail() {
  const id = useSearchParams().get("id") ?? "";
  const [data, setData] = useState<AdminCustomerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api.customer(id).then(
      (r) => !cancelled && setData(r),
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!id) return <p className="error">Müşteri seçilmedi.</p>;
  const c = data?.customer;

  return (
    <>
      <Link href="/musteriler" className="back">
        ‹ Tüm müşteriler
      </Link>
      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? <p className="muted">Yükleniyor…</p> : null}

      {data && c ? (
        <>
          <div className="page-head">
            <div>
              <h1>{c.name || "İsimsiz müşteri"}</h1>
              <p className="muted small">
                {c.registered ? "Uygulamada hesabı var" : "Misafir (hesap açmadan sipariş vermiş)"} · Kayıt{" "}
                {formatDateTime(c.createdAt)}
              </p>
            </div>
          </div>

          <div className="kpis">
            <div className="kpi hero">
              <span>Toplam harcama</span>
              <strong>{tl(c.totalSpent)}</strong>
              <small>{c.deliveredCount} teslim edilen sipariş</small>
            </div>
            <div className="kpi">
              <span>Sipariş</span>
              <strong>{c.orderCount}</strong>
              <small>{c.cancelledCount} iptal / ret</small>
            </div>
            <div className="kpi">
              <span>Ortalama sipariş</span>
              <strong>{c.deliveredCount ? tl(Math.round(c.totalSpent / c.deliveredCount)) : "–"}</strong>
            </div>
            <div className="kpi">
              <span>Son sipariş</span>
              <strong>{ago(c.lastOrderAt)}</strong>
            </div>
            <div className="kpi">
              <span>ÜFFpara puanı</span>
              <strong>{c.pointsBalance}</strong>
            </div>
          </div>

          <div className="grid2">
            <section className="card">
              <h2>İletişim</h2>
              <dl className="facts">
                <dt>Telefon</dt>
                <dd>
                  <a href={`tel:${c.phone}`}>{c.phone}</a>
                </dd>
                <dt>E-posta</dt>
                <dd>{c.email ?? "–"}</dd>
                <dt>KVKK onayı</dt>
                <dd>{c.kvkkAcceptedAt ? formatDateTime(c.kvkkAcceptedAt) : "–"}</dd>
                <dt>Sık sipariş</dt>
                <dd>
                  {data.favoriteRestaurants.length
                    ? data.favoriteRestaurants.map((f, i) => (
                        <span key={f.restaurantId}>
                          {i ? ", " : ""}
                          <Link href={`/restoran?id=${encodeURIComponent(f.restaurantId)}`}>{f.name}</Link> ({f.orderCount})
                        </span>
                      ))
                    : "–"}
                </dd>
              </dl>
              {data.blocks.length ? (
                <>
                  <h3>Engelleyen restoranlar</h3>
                  <ul className="addresses">
                    {data.blocks.map((b, i) => (
                      <li key={i}>
                        <strong>{b.restaurantName}</strong>{" "}
                        <span className="muted small">{formatDateTime(b.createdAt)}</span>
                        {b.reason ? <div className="small">{b.reason}</div> : null}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </section>

            <section className="card">
              <h2>Adresler</h2>
              {data.addresses.length ? (
                <ul className="addresses">
                  {data.addresses.map((a, i) => (
                    <li key={i}>
                      {a.address}
                      <div className="muted small">
                        {a.area ? `${a.area} · ` : ""}
                        {a.orderCount} sipariş · son {formatDateTime(a.lastUsedAt)}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">Henüz sipariş vermemiş.</p>
              )}
            </section>
          </div>

          {data.referral ? <ReferralCard r={data.referral} /> : null}

          <section className="card">
            <h2>Siparişler{data.orders.length >= 100 ? " (son 100)" : ""}</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Tarih</th>
                    <th>Restoran</th>
                    <th>Ürünler</th>
                    <th>Durum</th>
                    <th>Ödeme</th>
                    <th className="num">Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders.map((o) => (
                    <tr key={o.id}>
                      <td>#{o.code}</td>
                      <td className="small">{formatDateTime(o.createdAt)}</td>
                      <td>
                        <Link href={`/restoran?id=${encodeURIComponent(o.restaurantId)}`}>{o.restaurantName}</Link>
                      </td>
                      <td className="small">{o.itemSummary}</td>
                      <td>
                        <span className={`status s-${o.status.toLowerCase()}`}>{ORDER_STATUS_LABELS_TR[o.status]}</span>
                      </td>
                      <td className="small">{paymentLabelTR(o)}</td>
                      <td className="num">{tl(o.total)}</td>
                    </tr>
                  ))}
                  {data.orders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="muted center">
                        Henüz sipariş yok.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          {data.reviews.length ? (
            <section className="card">
              <h2>Yorumları</h2>
              <ul className="reviews">
                {data.reviews.map((v) => (
                  <li key={v.id}>
                    <strong>{v.restaurantName}</strong> ★ {v.restaurantRating}{" "}
                    <span className="muted small">
                      lezzet {v.orderRating} · {formatDateTime(v.createdAt)}
                    </span>
                    {v.comment ? <p>{v.comment}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** Arkadaş daveti: kodu, kimin davetiyle geldiği, davet ettikleri */
function ReferralCard({ r }: { r: AdminCustomerReferral }) {
  return (
    <section className="card">
      <h2>Arkadaş daveti</h2>
      <dl className="facts">
        <dt>Davet kodu</dt>
        <dd>{r.code ? <strong>{r.code}</strong> : <span className="muted">Henüz üretilmedi (Hesabım’da açınca oluşur)</span>}</dd>
        <dt>Davet eden</dt>
        <dd>
          {r.referredBy ? (
            <>
              <Link href={`/musteri?id=${encodeURIComponent(r.referredBy.id)}`}>
                {r.referredBy.name || "İsimsiz"}
              </Link>{" "}
              <span className="muted small">{r.referredBy.phone}</span>
              {" · "}
              {r.rewardedAt
                ? `ödül verildi (${formatDateTime(r.rewardedAt)})`
                : "ödül bekliyor (ilk 500 TL+ teslim edilmiş sipariş)"}
            </>
          ) : (
            "–"
          )}
        </dd>
        <dt>Davet ettikleri</dt>
        <dd>
          {r.invited.length} kişi · {r.invited.filter((i) => i.rewardedAt).length * REFERRAL_REWARD_POINTS} ÜFFpara kazandı
        </dd>
      </dl>
      {r.invited.length ? (
        <ul className="addresses">
          {r.invited.map((i) => (
            <li key={i.id}>
              <Link href={`/musteri?id=${encodeURIComponent(i.id)}`}>{i.name || "İsimsiz"}</Link>{" "}
              <span className="muted small">
                {i.phone} · üyelik {formatDateTime(i.joinedAt)} ·{" "}
                {i.rewardedAt ? `ödül verildi ${formatDateTime(i.rewardedAt)}` : "ödül bekliyor"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
