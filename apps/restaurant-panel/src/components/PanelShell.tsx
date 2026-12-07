"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { OrderStatus, type RestaurantSummary } from "@uff/shared";
import { api } from "@/lib/api";
import { BRAND } from "@/lib/format";
import { OrderDetail } from "./OrderDetail";
import { PanelProvider, usePanel } from "./PanelProvider";
import { RestaurantPicker } from "./RestaurantPicker";

const STORAGE_KEY = "uff:restaurantId";

/** Giriş sistemi gelene kadar: restoran seçimi tarayıcıda saklanır. */
export function PanelShell({ children }: { children: React.ReactNode }) {
  const [restaurant, setRestaurant] = useState<RestaurantSummary | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    const load = saved
      ? api.restaurant(saved).catch(() => {
          localStorage.removeItem(STORAGE_KEY);
          return null;
        })
      : Promise.resolve(null);
    void load.then((r) => {
      setRestaurant(r);
      setReady(true);
    });
  }, []);

  if (!ready) return <main className="container narrow muted">Yükleniyor…</main>;

  if (!restaurant) {
    return (
      <RestaurantPicker
        onPick={(r) => {
          localStorage.setItem(STORAGE_KEY, r.id);
          setRestaurant(r);
        }}
      />
    );
  }

  return (
    <PanelProvider
      key={restaurant.id}
      restaurant={restaurant}
      onSwitch={() => {
        localStorage.removeItem(STORAGE_KEY);
        setRestaurant(null);
      }}
    >
      <Layout>{children}</Layout>
    </PanelProvider>
  );
}

const NAV = [
  { href: "/", label: "Canlı siparişler", icon: "🔔" },
  { href: "/gecmis", label: "Geçmiş siparişler", icon: "🧾" },
  { href: "/kazanc", label: "Kazançlar", icon: "📈" },
  { href: "/menu", label: "Menü", icon: "🍽️" },
  { href: "/ayarlar", label: "Ayarlar", icon: "⚙️" },
] as const;

function Layout({ children }: { children: React.ReactNode }) {
  const { restaurant, setRestaurant, connected, active, error, setError, selected, openOrder } = usePanel();
  const pathname = usePathname();
  const pending = active.filter((o) => o.status === OrderStatus.PENDING).length;

  async function toggleOpen() {
    try {
      setRestaurant(await api.updateSettings(restaurant.id, { isOpen: !restaurant.isOpen }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="logo">{BRAND}</div>
        <div className="sidebar-restaurant">
          <strong>{restaurant.name}</strong>
          <span className="muted small">
            <span className={`dot ${connected ? "on" : "off"}`} /> {connected ? "Canlı bağlantı açık" : "Bağlanıyor…"}
          </span>
        </div>
        <nav>
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className={pathname === item.href ? "active" : ""}>
              <span aria-hidden>{item.icon}</span>
              {item.label}
              {item.href === "/" && pending ? <span className="nav-badge">{pending}</span> : null}
            </Link>
          ))}
        </nav>
        <button className={`toggle ${restaurant.isOpen ? "open" : "closed"}`} onClick={toggleOpen}>
          {restaurant.isOpen ? "Sipariş alıyor · Kapat" : "Kapalı · Siparişe aç"}
        </button>
      </aside>
      <main className="content">
        {error ? (
          <p className="error banner">
            {error}{" "}
            <button className="link" onClick={() => setError(null)}>
              Kapat
            </button>
          </p>
        ) : null}
        {children}
      </main>
      {selected ? <OrderDetail order={selected} onClose={() => openOrder(null)} /> : null}
    </div>
  );
}
