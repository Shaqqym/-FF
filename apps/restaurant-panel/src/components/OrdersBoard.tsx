"use client";

import { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import {
  ACTIVE_ORDER_STATUSES,
  OrderStatus,
  SocketEvents,
  type OrderDto,
  type OrderStatusChangedEvent,
  type RestaurantSummary,
} from "@uff/shared";
import { API_URL, api } from "@/lib/api";
import { playNewOrderSound } from "@/lib/alert";
import { OrderCard } from "./OrderCard";

const COLUMNS: { title: string; statuses: OrderStatus[] }[] = [
  { title: "Yeni siparişler", statuses: [OrderStatus.PENDING] },
  { title: "Hazırlanıyor", statuses: [OrderStatus.ACCEPTED, OrderStatus.PREPARING] },
  { title: "Yolda", statuses: [OrderStatus.ON_THE_WAY] },
];

const isActive = (s: OrderStatus) => ACTIVE_ORDER_STATUSES.includes(s);

export function OrdersBoard({
  restaurant: initial,
  onSwitch,
}: {
  restaurant: RestaurantSummary;
  onSwitch: () => void;
}) {
  const [restaurant, setRestaurant] = useState(initial);
  const [active, setActive] = useState<OrderDto[]>([]);
  const [recent, setRecent] = useState<OrderDto[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  const refresh = useCallback(async () => {
    try {
      const [a, r, info] = await Promise.all([
        api.orders(initial.id, "active"),
        api.orders(initial.id, "recent"),
        api.restaurant(initial.id),
      ]);
      setActive(a);
      setRecent(r);
      setRestaurant(info);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [initial.id]);

  /** Bir siparişin yeni hâlini doğru listeye yerleştirir. */
  const place = useCallback((order: OrderDto) => {
    setActive((list) => {
      const rest = list.filter((o) => o.id !== order.id);
      return isActive(order.status) ? [...rest, order].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : rest;
    });
    setRecent((list) => {
      const rest = list.filter((o) => o.id !== order.id);
      return isActive(order.status) ? rest : [order, ...rest];
    });
  }, []);

  useEffect(() => {
    const socket = io(`${API_URL}/orders`, { transports: ["websocket"] });
    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join:restaurant", initial.id);
      void refresh(); // bağlantı koptuysa arada kaçan siparişleri al
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on(SocketEvents.ORDER_CREATED, (order: OrderDto) => {
      place(order);
      setFreshIds((s) => new Set(s).add(order.id));
      playNewOrderSound();
    });
    socket.on(SocketEvents.ORDER_STATUS_CHANGED, (e: OrderStatusChangedEvent) => {
      // Başka bir cihazdan yapılan değişiklik olabilir: güncel siparişi çekip yerleştir
      api.order(e.orderId).then(place, () => undefined);
    });
    return () => {
      socket.close();
    };
  }, [initial.id, place, refresh]);

  // "x dk önce" yazıları için dakikada bir yenile
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Bekleyen sipariş varsa sekme başlığında göster
  const pending = active.filter((o) => o.status === OrderStatus.PENDING).length;
  useEffect(() => {
    document.title = pending ? `(${pending}) Yeni sipariş · ÜFF` : "ÜFF Restoran Paneli";
  }, [pending]);

  async function act(order: OrderDto, status: OrderStatus) {
    setBusyId(order.id);
    try {
      place(await api.updateStatus(order.id, status));
      setFreshIds((s) => {
        const next = new Set(s);
        next.delete(order.id);
        return next;
      });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      void refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function toggleOpen() {
    try {
      setRestaurant(await api.setOpen(restaurant.id, !restaurant.isOpen));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="container wide">
      <div className="topbar">
        <div>
          <h1>{restaurant.name}</h1>
          <p className="muted">
            <span className={`dot ${connected ? "on" : "off"}`} /> {connected ? "Canlı bağlantı açık" : "Bağlantı yok, yeniden bağlanıyor…"}
            {" · "}
            <button className="link" onClick={onSwitch}>
              Restoran değiştir
            </button>
          </p>
        </div>
        <button className={`toggle ${restaurant.isOpen ? "open" : "closed"}`} onClick={toggleOpen}>
          {restaurant.isOpen ? "Sipariş alıyor · Kapat" : "Kapalı · Siparişe aç"}
        </button>
      </div>

      {error ? <p className="error banner">{error}</p> : null}

      <div className="board">
        {COLUMNS.map((col) => {
          const orders = active.filter((o) => col.statuses.includes(o.status));
          return (
            <section key={col.title} className="column">
              <h2>
                {col.title} <span className="count">{orders.length}</span>
              </h2>
              {orders.length === 0 ? <p className="muted empty">Sipariş yok</p> : null}
              {orders.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  now={now}
                  busy={busyId === o.id}
                  fresh={freshIds.has(o.id)}
                  onAction={(s) => void act(o, s)}
                />
              ))}
            </section>
          );
        })}
      </div>

      <section className="recent">
        <h2>Son 24 saat (kapanan siparişler)</h2>
        {recent.length === 0 ? <p className="muted">Henüz yok</p> : null}
        <div className="recent-grid">
          {recent.map((o) => (
            <OrderCard key={o.id} order={o} now={now} busy={false} />
          ))}
        </div>
      </section>
    </main>
  );
}
