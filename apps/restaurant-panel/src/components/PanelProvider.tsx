"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { io } from "socket.io-client";
import {
  ACTIVE_ORDER_STATUSES,
  OrderStatus,
  SocketEvents,
  trDateKey,
  type CourierDto,
  type OrderDto,
  type OrderStatusChangedEvent,
  type RestaurantSessionDto,
  type RestaurantSummary,
} from "@uff/shared";
import { API_URL, api, session } from "@/lib/api";
import { playNewOrderSound } from "@/lib/alert";
import { BRAND } from "@/lib/format";

const isActive = (s: OrderStatus) => ACTIVE_ORDER_STATUSES.includes(s);
const byCreated = (a: OrderDto, b: OrderDto) => a.createdAt.localeCompare(b.createdAt);

interface PanelState {
  restaurant: RestaurantSummary;
  setRestaurant: (r: RestaurantSummary) => void;
  /** Kayıtta kabul edilen komisyon yüzdesi */
  commissionPercent: number | null;
  owner: RestaurantSessionDto["owner"];
  /** Hesabın yönettiği tüm restoranlar */
  restaurants: RestaurantSessionDto["restaurants"];
  /** Paneli hesabın başka bir restoranına geçirir */
  switchRestaurant: (restaurantId: string) => Promise<void>;
  /** Yeni restoran eklendikten sonra oturumu günceller (panel yeni restorana geçer) */
  setAccount: (account: RestaurantSessionDto) => void;
  /** ÜFF yönetimi restoranı kapattıysa */
  suspension: RestaurantSessionDto["suspension"];
  logout: () => void;
  connected: boolean;
  /** Süren siparişler (en eski önce) */
  active: OrderDto[];
  /** Bugün kapanan siparişler (en yeni önce) */
  todayClosed: OrderDto[];
  freshIds: Set<string>;
  busyId: string | null;
  error: string | null;
  setError: (e: string | null) => void;
  act: (order: OrderDto, status: OrderStatus, courier?: CourierDto | null) => Promise<void>;
  /** Açık sipariş detayı (fiş penceresi) */
  selected: OrderDto | null;
  openOrder: (order: OrderDto | null) => void;
  /** Kapanan siparişlerden biri değiştiğinde artar; geçmiş sayfası yenilenir */
  version: number;
}

const PanelContext = createContext<PanelState | null>(null);

export function usePanel(): PanelState {
  const ctx = useContext(PanelContext);
  if (!ctx) throw new Error("usePanel yalnızca PanelProvider içinde kullanılabilir");
  return ctx;
}

export function PanelProvider({
  account,
  onAccount,
  onLogout,
  children,
}: {
  account: RestaurantSessionDto;
  onAccount: (account: RestaurantSessionDto) => void;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const initial = account.restaurant;
  const [restaurant, setRestaurant] = useState(initial);
  const [suspension, setSuspension] = useState(account.suspension ?? null);
  const [active, setActive] = useState<OrderDto[]>([]);
  const [todayClosed, setTodayClosed] = useState<OrderDto[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<OrderDto | null>(null);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const [a, closed, info] = await Promise.all([
        api.activeOrders(initial.id),
        api.history(initial.id, trDateKey()),
        api.restaurant(initial.id),
      ]);
      setActive(a);
      setTodayClosed(closed);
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
      return isActive(order.status) ? [...rest, order].sort(byCreated) : rest;
    });
    setTodayClosed((list) => {
      const rest = list.filter((o) => o.id !== order.id);
      return isActive(order.status) ? rest : [order, ...rest];
    });
    setSelectedSnapshot((s) => (s?.id === order.id ? order : s));
    if (!isActive(order.status)) setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    const socket = io(`${API_URL}/orders`, { transports: ["websocket"] });
    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join:restaurant", { token: session.get() });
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

  // Gece yarısı "bugün" listesini sıfırla; çalışma saatine göre açılıp kapanmayı da yansıt
  useEffect(() => {
    let day = trDateKey();
    const t = setInterval(() => {
      api.restaurant(initial.id).then((r) => setRestaurant(r), () => undefined);
      api.me().then((a) => setSuspension(a.suspension ?? null), () => undefined);
      if (trDateKey() === day) return;
      day = trDateKey();
      void refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [refresh, initial.id]);

  // Bekleyen sipariş varsa sekme başlığında göster
  const pending = active.filter((o) => o.status === OrderStatus.PENDING).length;
  useEffect(() => {
    document.title = pending ? `(${pending}) Yeni sipariş · ${BRAND}` : `${BRAND} · Restoran Paneli`;
  }, [pending]);

  const act = useCallback(
    async (order: OrderDto, status: OrderStatus, courier?: CourierDto | null) => {
      setBusyId(order.id);
      try {
        place(await api.updateStatus(order.id, status, courier));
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
    },
    [place, refresh],
  );

  const switchRestaurant = useCallback(
    async (restaurantId: string) => {
      if (restaurantId === initial.id) return;
      try {
        onAccount(await api.switchRestaurant(restaurantId));
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [initial.id, onAccount],
  );

  const openOrder = useCallback((order: OrderDto | null) => {
    setSelectedId(order?.id ?? null);
    setSelectedSnapshot(order);
    if (order)
      setFreshIds((s) => {
        if (!s.has(order.id)) return s;
        const next = new Set(s);
        next.delete(order.id);
        return next;
      });
  }, []);

  // Açık detay her zaman en güncel hâli gösterir
  const selected =
    (selectedId && (active.find((o) => o.id === selectedId) ?? todayClosed.find((o) => o.id === selectedId))) ||
    selectedSnapshot;

  return (
    <PanelContext.Provider
      value={{
        restaurant,
        setRestaurant,
        commissionPercent: account.commissionPercent,
        owner: account.owner,
        restaurants: account.restaurants ?? [],
        switchRestaurant,
        setAccount: onAccount,
        suspension,
        logout: onLogout,
        connected,
        active,
        todayClosed,
        freshIds,
        busyId,
        error,
        setError,
        act,
        selected,
        openOrder,
        version,
      }}
    >
      {children}
    </PanelContext.Provider>
  );
}
