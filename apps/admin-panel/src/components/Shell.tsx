"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAdmin } from "./AdminGate";

export function Shell({ children }: { children: ReactNode }) {
  const { logout } = useAdmin();
  const path = usePathname();
  const customers = path.startsWith("/musteri");
  return (
    <>
      <header className="topbar">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/uff-logo.svg" alt="ÜFF" />
          <span>Yönetim Paneli</span>
        </Link>
        <nav className="topnav">
          <Link href="/" className={customers ? "" : "active"}>
            Restoranlar
          </Link>
          <Link href="/musteriler" className={customers ? "active" : ""}>
            Müşteriler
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
