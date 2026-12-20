import type {
  AdminCustomerDetail,
  AdminCustomerList,
  AdminCustomerSort,
  AdminLoginResponse,
  AdminOverview,
  AdminPlatformCampaignDto,
  AdminPasswordResetDto,
  AdminReferralList,
  AdminRestaurantDetail,
  MenuImportCommitRequest,
  MenuImportCommitResponse,
  MenuImportDraft,
  MenuImportRecord,
  PlatformCampaignInput,
  PlatformSettingsDto,
  PlatformSettingsInput,
  ReportPeriod,
  SupportStatus,
  SupportTicketDto,
} from "@uff/shared";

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
  suspend: (id: string, reason: string) =>
    call<{ ok: true }>(`/admin/restaurants/${encodeURIComponent(id)}/suspend`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  unsuspend: (id: string) =>
    call<{ ok: true }>(`/admin/restaurants/${encodeURIComponent(id)}/unsuspend`, { method: "POST" }),
  setCommission: (id: string, percent: number) =>
    call<{ ok: true }>(`/admin/restaurants/${encodeURIComponent(id)}/commission`, {
      method: "POST",
      body: JSON.stringify({ percent }),
    }),
  setBusy: (id: string, minutes: number) =>
    call<{ ok: true }>(`/admin/restaurants/${encodeURIComponent(id)}/busy`, {
      method: "POST",
      body: JSON.stringify({ minutes }),
    }),
  setOpen: (id: string, isOpen: boolean) =>
    call<{ ok: true }>(`/admin/restaurants/${encodeURIComponent(id)}/open`, {
      method: "POST",
      body: JSON.stringify({ isOpen }),
    }),
  removeRestaurant: (id: string, confirmName: string) =>
    call<{ ok: true }>(`/admin/restaurants/${encodeURIComponent(id)}`, {
      method: "DELETE",
      body: JSON.stringify({ confirmName }),
    }),
  customers: (q: string, sort: AdminCustomerSort, page: number) =>
    call<AdminCustomerList>(`/admin/customers?q=${encodeURIComponent(q)}&sort=${sort}&page=${page}`),
  customer: (id: string) => call<AdminCustomerDetail>(`/admin/customers/${encodeURIComponent(id)}`),
  referrals: () => call<AdminReferralList>("/admin/referrals"),
  retryRefund: (orderId: string) =>
    call<{ ok: boolean; message: string }>(`/admin/orders/${encodeURIComponent(orderId)}/refund`, { method: "POST" }),
  settings: () => call<PlatformSettingsDto>("/admin/settings"),
  platformCampaigns: () => call<AdminPlatformCampaignDto[]>("/admin/platform-campaigns"),
  createPlatformCampaign: (input: PlatformCampaignInput) =>
    call<AdminPlatformCampaignDto[]>("/admin/platform-campaigns", { method: "POST", body: JSON.stringify(input) }),
  updatePlatformCampaign: (id: string, input: PlatformCampaignInput) =>
    call<AdminPlatformCampaignDto[]>(`/admin/platform-campaigns/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  setPlatformCampaignActive: (id: string, active: boolean) =>
    call<AdminPlatformCampaignDto[]>(`/admin/platform-campaigns/${encodeURIComponent(id)}/active`, {
      method: "PATCH",
      body: JSON.stringify({ active }),
    }),
  deletePlatformCampaign: (id: string) =>
    call<AdminPlatformCampaignDto[]>(`/admin/platform-campaigns/${encodeURIComponent(id)}`, { method: "DELETE" }),
  saveSettings: (input: PlatformSettingsInput) =>
    call<PlatformSettingsDto>("/admin/settings", { method: "POST", body: JSON.stringify(input) }),
  tickets: (status: SupportStatus | "ALL") => call<SupportTicketDto[]>(`/admin/support?status=${status}`),
  replyTicket: (id: string, reply: string) =>
    call<SupportTicketDto>(`/admin/support/${encodeURIComponent(id)}/reply`, {
      method: "POST",
      body: JSON.stringify({ reply }),
    }),
  closeTicket: (id: string) =>
    call<SupportTicketDto>(`/admin/support/${encodeURIComponent(id)}/close`, { method: "POST" }),
  passwordResets: () => call<AdminPasswordResetDto[]>("/admin/password-resets"),
  menuImportStatus: (id: string) =>
    call<{ aiEnabled: boolean; history: MenuImportRecord[] }>(
      `/admin/restaurants/${encodeURIComponent(id)}/menu-import`,
    ),
  menuImportUrl: (id: string, url: string) =>
    call<MenuImportDraft>(`/admin/restaurants/${encodeURIComponent(id)}/menu-import/url`, {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  menuImportHtml: (id: string, html: string) =>
    call<MenuImportDraft>(`/admin/restaurants/${encodeURIComponent(id)}/menu-import/html`, {
      method: "POST",
      body: html,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }),
  menuImportText: (id: string, text: string, sourceUrl: string | null) =>
    call<MenuImportDraft>(`/admin/restaurants/${encodeURIComponent(id)}/menu-import/text`, {
      method: "POST",
      body: JSON.stringify({ text, sourceUrl }),
    }),
  menuImportCommit: (id: string, input: MenuImportCommitRequest) =>
    call<MenuImportCommitResponse>(`/admin/restaurants/${encodeURIComponent(id)}/menu-import/commit`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
};
