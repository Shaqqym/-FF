"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BUSY_EXTRA_OPTIONS, OrderStatus, type RestaurantSessionDto } from "@uff/shared";
import { api, session, setUnauthorizedHandler } from "@/lib/api";
import { BRAND } from "@/lib/format";
import { AuthScreen } from "./AuthScreen";
import { OrderDetail } from "./OrderDetail";
import { PanelProvider, usePanel } from "./PanelProvider";

/** Oturum yoksa giriş/kayıt ekranı, varsa panel. */
export function PanelShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Tanıtım ve kayıt sitesi girişsiz açılır
  if (pathname === "/kayit" || pathname.startsWith("/kayit/")) return <>{children}</>;
  return <AuthGate>{children}</AuthGate>;
}

function AuthGate({ children }: { children: React.ReactNode }) {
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
      onAccount={setAccount}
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
  { href: "/rafta-kalmasin", label: "Rafta kalmasın", icon: "🎁" },
  { href: "/kampanyalar", label: "Kampanyalar", icon: "🏷️" },
  { href: "/yorumlar", label: "Yorumlar", icon: "⭐" },
  { href: "/asistan", label: "Yapay zeka asistanı", icon: "✨" },
  { href: "/entegrasyonlar", label: "Entegrasyonlar", icon: "🔌" },
  { href: "/ayarlar", label: "Ayarlar", icon: "⚙️" },
] as const;

/** Aynı hesaptaki restoranlar arasında geçiş + yeni restoran ekleme */
function RestaurantSwitcher() {
  const { restaurant, restaurants, switchRestaurant } = usePanel();
  if (restaurants.length < 2)
    return (
      <>
        <strong>{restaurant.name}</strong>
        <Link href="/restoran-ekle" className="link add-restaurant">
          + Başka restoranını ekle
        </Link>
      </>
    );
  return (
    <>
      <label className="switcher">
        <span className="small">Restoran</span>
        <select value={restaurant.id} onChange={(e) => void switchRestaurant(e.target.value)}>
          {restaurants.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
              {r.suspended ? " (kapatıldı)" : r.isOpen ? " · açık" : ""}
            </option>
          ))}
        </select>
      </label>
      <Link href="/restoran-ekle" className="link add-restaurant">
        + Yeni restoran ekle
      </Link>
    </>
  );
}

function Layout({ children }: { children: React.ReactNode }) {
  const { restaurant, setRestaurant, logout, connected, active, error, setError, selected, openOrder, suspension } =
    usePanel();
  const pathname = usePathname();
  const pending = active.filter((o) => o.status === OrderStatus.PENDING).length;

  const [busyMenu, setBusyMenu] = useState(false);

  async function setBusy(minutes: number) {
    setBusyMenu(false);
    try {
      setRestaurant(await api.updateSettings(restaurant.id, { busyExtraMinutes: minutes }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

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
          <RestaurantSwitcher />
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
        <div className="busy-box">
          {restaurant.busyExtraMinutes ? (
            <button className="toggle busy on" onClick={() => void setBusy(0)} title="Teslimat süreleri normale döner">
              Yoğun (+{restaurant.busyExtraMinutes} dk) · Normale dön
            </button>
          ) : (
            <button className="toggle busy" onClick={() => setBusyMenu((v) => !v)} aria-expanded={busyMenu}>
              Yoğuna al
            </button>
          )}
          {busyMenu && !restaurant.busyExtraMinutes ? (
            <div className="busy-options">
              <span className="small">Teslimat süresine eklensin:</span>
              <div>
                {BUSY_EXTRA_OPTIONS.map((m) => (
                  <button key={m} onClick={() => void setBusy(m)}>
                    +{m} dk
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <button className={`toggle ${restaurant.isOpen ? "open" : "closed"}`} onClick={toggleOpen}>
          {restaurant.isOpen ? "Sipariş alıyor · Kapat" : "Kapalı · Siparişe aç"}
        </button>
      </aside>
      <main className="content">
        {suspension ? (
          <p className="error banner">
            ⛔ Restoranınız ÜFF yönetimi tarafından geçici olarak kapatıldı. Müşteriler sizi şu an göremiyor ve yeni sipariş
            gelmiyor.{suspension.reason ? ` Sebep: ${suspension.reason}.` : ""} Bilgi için ÜFF ile iletişime geçin.
          </p>
        ) : null}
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
