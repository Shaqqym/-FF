"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { OrderStatus, type RestaurantSessionDto } from "@uff/shared";
import { api, session, setUnauthorizedHandler } from "@/lib/api";
import { BRAND } from "@/lib/format";
import { AuthScreen } from "./AuthScreen";
import { OrderDetail } from "./OrderDetail";
import { PanelProvider, usePanel } from "./PanelProvider";

/** Oturum yoksa giriş/kayıt ekranı, varsa panel. */
export function PanelShell({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<RestaurantSessionDto | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Eski sürümün "seçili restoran" kaydı artık kullanılmıyor
    localStorage.removeItem("uff:restaurantId");
    setUnauthorizedHandler(() => setAccount(null));
    const load = session.get()
      ? api.me().catch(() => {
          session.clear();
          return null;
        })
      : Promise.resolve(null);
    void load.then((a) => {
      setAccount(a);
      setReady(true);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  if (!ready) return <main className="container narrow muted">Yükleniyor…</main>;

  if (!account) {
    return (
      <AuthScreen
        onAuthed={({ token, ...a }) => {
          session.set(token);
          setAccount(a);
        }}
      />
    );
  }

  return (
    <PanelProvider
      key={account.restaurant.id}
      account={account}
      onLogout={() => {
        void api.logout().catch(() => undefined).finally(session.clear);
        setAccount(null);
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
  const { restaurant, setRestaurant, logout, connected, active, error, setError, selected, openOrder } = usePanel();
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
        <div className="logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/uff-mark.svg" alt="" className="logo-mark" />
          {BRAND}
        </div>
        <div className="sidebar-restaurant">
          <strong>{restaurant.name}</strong>
          <span className="muted small">
            <span className={`dot ${connected ? "on" : "off"}`} /> {connected ? "Canlı bağlantı açık" : "Bağlanıyor…"}
          </span>
          <button className="link logout" onClick={logout}>
            Çıkış yap
          </button>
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
