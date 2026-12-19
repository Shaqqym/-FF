"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  REFERRAL_MIN_ORDER_KURUS,
  REFERRAL_REWARD_POINTS,
  pointsToKurus,
  type AdminReferralList,
} from "@uff/shared";
import { api } from "@/lib/api";
import { formatDateTime, tl } from "@/lib/format";

/** Arkadaş davetleri: kim kimi davet etti, ödül verildi mi. */
export function Referrals() {
  const [data, setData] = useState<AdminReferralList | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.referrals().then(
      (r) => !cancelled && setData(r),
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const customer = (c: { id: string; name: string | null; phone: string }) => (
    <>
      <Link href={`/musteri?id=${encodeURIComponent(c.id)}`}>{c.name || "İsimsiz"}</Link>
      <div className="muted small">{c.phone}</div>
    </>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Arkadaş davetleri</h1>
          <p className="muted small">
            Davetle üye olan müşterinin {tl(REFERRAL_MIN_ORDER_KURUS)} ve üzeri ilk teslim edilmiş siparişinde davet
            edene bir kez {REFERRAL_REWARD_POINTS} ÜFFpara verilir.
          </p>
        </div>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? <p className="muted">Yükleniyor…</p> : null}
      {data ? (
        <>
          <div className="kpis">
            <div className="kpi hero">
              <span>Davetle üye olan</span>
              <strong>{data.totalInvited}</strong>
              <small>toplam</small>
            </div>
            <div className="kpi">
              <span>Ödül kazandıran</span>
              <strong>{data.totalRewarded}</strong>
              <small>ilk uygun siparişini aldı</small>
            </div>
            <div className="kpi">
              <span>Verilen ÜFFpara</span>
              <strong>{data.totalPointsGiven}</strong>
              <small>{tl(pointsToKurus(data.totalPointsGiven))} değerinde</small>
            </div>
          </div>
          <section className="card">
            <h2>Davetler{data.rows.length >= 500 ? " (son 500)" : ""}</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Davet eden</th>
                    <th>Kod</th>
                    <th>Davet edilen</th>
                    <th>Üyelik</th>
                    <th>Ödül</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.invited.id}>
                      <td>{customer(r.referrer)}</td>
                      <td>
                        <strong>{r.referrer.code ?? "–"}</strong>
                      </td>
                      <td>{customer(r.invited)}</td>
                      <td className="small">{formatDateTime(r.joinedAt)}</td>
                      <td className="small">
                        {r.rewardedAt ? `✅ ${formatDateTime(r.rewardedAt)}` : <span className="muted">Bekliyor</span>}
                      </td>
                    </tr>
                  ))}
                  {data.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="muted center">
                        Henüz davetle üye olan yok.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </>
  );
}
