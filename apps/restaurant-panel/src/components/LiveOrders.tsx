"use client";

import Link from "next/link";
import { OrderStatus, formatTRY } from "@uff/shared";
import { useNow } from "@/lib/useNow";
import { OrderCard } from "./OrderCard";
import { usePanel } from "./PanelProvider";

const COLUMNS: { title: string; hint: string; statuses: OrderStatus[] }[] = [
  { title: "Onay bekliyor", hint: "Yeni gelen siparişler", statuses: [OrderStatus.PENDING] },
  { title: "Hazırlanıyor", hint: "Onaylanan, mutfakta", statuses: [OrderStatus.ACCEPTED, OrderStatus.PREPARING] },
  { title: "Yolda", hint: "Kuryede", statuses: [OrderStatus.ON_THE_WAY] },
];

export function LiveOrders() {
  const { active, todayClosed } = usePanel();
  const now = useNow();
  const delivered = todayClosed.filter((o) => o.status === OrderStatus.DELIVERED);
  const deliveredTotal = delivered.reduce((s, o) => s + o.total, 0);

  return (
    <>
      <div className="page-head">
        <h1>Canlı siparişler</h1>
        <p className="muted">Yeni sipariş gelince sesli uyarı çalar. Karta tıklayınca içerik, adres ve fiş açılır.</p>
      </div>

      <div className="board">
        {COLUMNS.map((col) => {
          const orders = active.filter((o) => col.statuses.includes(o.status));
          return (
            <section key={col.title} className={`column col-${col.statuses[0]}`}>
              <h2>
                {col.title} <span className="count">{orders.length}</span>
              </h2>
              <p className="muted small">{col.hint}</p>
              {orders.length === 0 ? <p className="muted empty">Sipariş yok</p> : null}
              {orders.map((o) => (
                <OrderCard key={o.id} order={o} now={now} />
              ))}
            </section>
          );
        })}
      </div>

      <section className="recent">
        <div className="section-head">
          <h2>Bugünün geçmiş siparişleri</h2>
          <span className="muted">
            {delivered.length} teslim edildi · {formatTRY(deliveredTotal)}
          </span>
          <Link href="/gecmis" className="link">
            Tüm geçmiş siparişler →
          </Link>
        </div>
        {todayClosed.length === 0 ? <p className="muted">Bugün henüz kapanan sipariş yok.</p> : null}
        <div className="recent-grid">
          {todayClosed.map((o) => (
            <OrderCard key={o.id} order={o} now={now} actions={false} />
          ))}
        </div>
      </section>
    </>
  );
}
