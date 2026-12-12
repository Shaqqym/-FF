"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, session, setUnauthorizedHandler } from "@/lib/api";

const Ctx = createContext<{ logout: () => void }>({ logout: () => {} });
export const useAdmin = () => useContext(Ctx);

/** Giriş yapılmadıysa şifre ekranını, yapıldıysa paneli gösterir. */
export function AdminGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"checking" | "out" | "in">("checking");

  useEffect(() => {
    setUnauthorizedHandler(() => setState("out"));
    const check = session.get() ? api.me() : Promise.reject(new Error("no session"));
    check.then(
      () => setState("in"),
      () => {
        session.clear();
        setState("out");
      },
    );
    return () => setUnauthorizedHandler(null);
  }, []);

  const logout = useCallback(() => {
    session.clear();
    setState("out");
  }, []);

  if (state === "checking") return <p className="center muted">Yükleniyor…</p>;
  if (state === "out") return <Login onDone={() => setState("in")} />;
  return <Ctx.Provider value={{ logout }}>{children}</Ctx.Provider>;
}

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.login(password);
      session.set(r.token);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form className="card login-card" onSubmit={submit}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/uff-logo.svg" alt="ÜFF" className="login-logo" />
        <h1>Yönetim Paneli</h1>
        <p className="muted small">Yalnızca ÜFF yöneticileri içindir.</p>
        <label>
          Şifre
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button className="primary" disabled={busy || !password}>
          {busy ? "Giriş yapılıyor…" : "Giriş yap"}
        </button>
      </form>
    </main>
  );
}
