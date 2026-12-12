import type { AdminLoginResponse, AdminOverview, AdminRestaurantDetail, ReportPeriod } from "@uff/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

const TOKEN_KEY = "uff:adminToken";

/** Yönetim paneli oturum token'ı (tarayıcıda saklanır, 12 saat geçerli). */
export const session = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = session.get();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new Error("Sunucuya ulaşılamadı");
  }
  const body = await res.json().catch(() => null);
  if (res.status === 401 && token && path !== "/admin/login") {
    session.clear();
    onUnauthorized?.();
  }
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "Bir şeyler ters gitti");
  return body as T;
}

export const api = {
  login: (password: string) =>
    call<AdminLoginResponse>("/admin/login", { method: "POST", body: JSON.stringify({ password }) }),
  me: () => call<{ ok: true }>("/admin/me"),
  overview: (period: ReportPeriod, date: string) =>
    call<AdminOverview>(`/admin/overview?period=${period}&date=${date}`),
  restaurant: (id: string, period: ReportPeriod, date: string) =>
    call<AdminRestaurantDetail>(`/admin/restaurants/${encodeURIComponent(id)}?period=${period}&date=${date}`),
};
