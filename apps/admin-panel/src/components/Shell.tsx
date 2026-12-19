"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAdmin } from "./AdminGate";

export function Shell({ children }: { children: ReactNode }) {
  const { logout } = useAdmin();
  const path = usePathname();
  const section = path.startsWith("/musteri")
    ? "customers"
    : path.startsWith("/davetler")
      ? "referrals"
    : path.startsWith("/destek")
      ? "support"
      : path.startsWith("/ayarlar")
        ? "settings"
        : "restaurants";
  const cls = (name: string) => (section === name ? "active" : "");
  return (
    <>
      <header className="topbar">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/uff-logo.svg" alt="ÜFF" />
          <span>Yönetim Paneli</span>
        </Link>
        <nav className="topnav">
          <Link href="/" className={cls("restaurants")}>
            Restoranlar
          </Link>
          <Link href="/musteriler" className={cls("customers")}>
            Müşteriler
          </Link>
          <Link href="/davetler" className={cls("referrals")}>
            Davetler
          </Link>
          <Link href="/destek" className={cls("support")}>
            Destek
          </Link>
          <Link href="/ayarlar" className={cls("settings")}>
            Ayarlar
          </Link>
        </nav>
        <button className="ghost" onClick={logout}>
          Çıkış
        </button>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
