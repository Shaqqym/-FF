"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { AdminCustomerList, AdminCustomerSort } from "@uff/shared";
import { api } from "@/lib/api";
import { ago, formatDateTime, tl } from "@/lib/format";

const SORTS: [AdminCustomerSort, string][] = [
  ["recent", "Son sipariş"],
  ["spent", "En çok harcayan"],
  ["orders", "En çok sipariş"],
  ["newest", "Yeni kayıt"],
];

/** Müşteri listesi: ad, telefon, son adres, sipariş ve harcama. */
export function Customers() {
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<AdminCustomerSort>("recent");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminCustomerList | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Yazmayı bitirince ara
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(input);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [input]);

  useEffect(() => {
    let cancelled = false;
    api.customers(q, sort, page).then(
      (r) => {
        if (cancelled) return;
        setData(r);
        setError(null);
      },
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [q, sort, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Müşteriler</h1>
          <p className="muted small">
            Harcama yalnızca teslim edilen siparişlerden. Adres, müşterinin son siparişinde yazdığı adrestir.
          </p>
        </div>
      </div>

      {data ? (
        <div className="kpis">
          <div className="kpi">
            <span>Toplam müşteri</span>
            <strong>{data.totals.customerCount}</strong>
          </div>
          <div className="kpi">
            <span>Uygulamada hesap açan</span>
            <strong>{data.totals.registeredCount}</strong>
          </div>
          <div className="kpi">
            <span>En az bir sipariş veren</span>
            <strong>{data.totals.orderingCount}</strong>
          </div>
        </div>
      ) : null}

      <div className="toolbar">
        <input
          type="search"
          placeholder="Ad, telefon ya da e-posta ara…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <div className="tabs small-tabs">
          {SORTS.map(([k, l]) => (
            <button
              key={k}
              className={sort === k ? "active" : ""}
              onClick={() => {
                setSort(k);
                setPage(1);
              }}
            >
              {l}
            </button>
          ))}
        </div>
        {data ? <span className="muted small">{data.total} müşteri</span> : null}
      </div>

      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? <p className="muted">Yükleniyor…</p> : null}

      {data ? (
        <>
          <div className="table-wrap card">
            <table>
              <thead>
                <tr>
                  <th>Müşteri</th>
                  <th>Telefon</th>
                  <th>Son adres</th>
                  <th className="num">Sipariş</th>
                  <th className="num">Harcama</th>
                  <th>Son sipariş</th>
                  <th>Kayıt</th>
                </tr>
              </thead>
              <tbody>
                {data.customers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/musteri?id=${encodeURIComponent(c.id)}`} className="rest-link">
                        {c.name || "İsimsiz"}
                      </Link>
                      <div className="badge-wrap">
                        {c.registered ? null : <span className="badge off">Misafir</span>}
                        {c.blockedByCount ? (
                          <span className="badge danger">{c.blockedByCount} restoran engelledi</span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <a href={`tel:${c.phone}`}>{c.phone}</a>
                      {c.email ? <div className="muted small">{c.email}</div> : null}
                    </td>
                    <td className="small">
                      {c.lastAddress ?? <span className="muted">–</span>}
                      {c.lastArea ? <div className="muted">{c.lastArea}</div> : null}
                    </td>
                    <td className="num">
                      {c.orderCount}
                      <div className="muted small">
                        {c.deliveredCount} teslim{c.cancelledCount ? ` · ${c.cancelledCount} iptal` : ""}
                      </div>
                    </td>
                    <td className="num strong">{tl(c.totalSpent)}</td>
                    <td className="small">{ago(c.lastOrderAt)}</td>
                    <td className="small">{formatDateTime(c.createdAt)}</td>
                  </tr>
                ))}
                {data.customers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="muted center">
                      Müşteri bulunamadı.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {pages > 1 ? (
            <div className="pager">
              <button className="outline" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
                ‹ Önceki
              </button>
              <span className="small">
                Sayfa {data.page} / {pages}
              </span>
              <button className="outline" disabled={data.page >= pages} onClick={() => setPage(data.page + 1)}>
                Sonraki ›
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}
