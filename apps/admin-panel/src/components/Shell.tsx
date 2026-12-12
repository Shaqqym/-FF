"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAdmin } from "./AdminGate";

export function Shell({ children }: { children: ReactNode }) {
  const { logout } = useAdmin();
  return (
    <>
      <header className="topbar">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/uff-logo.svg" alt="ÜFF" />
          <span>Yönetim Paneli</span>
        </Link>
        <button className="ghost" onClick={logout}>
          Çıkış
        </button>
      </header>
      <main className="page">{children}</main>
    </>
  );
}
