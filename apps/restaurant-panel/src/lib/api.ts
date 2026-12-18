import type {
  AddRestaurantRequest,
  ChangePasswordRequest,
  ForgotPasswordResponse,
  PlatformSettingsDto,
  AssistantRequest,
  AssistantResponse,
  AssistantStatus,
  CampaignDto,
  CampaignInput,
  CourierDto,
  CustomerBlockDto,
  ReviewDto,
  ReviewsPage,
  SurprisePackageDto,
  SurprisePackageInput,
  EarningsAccessDto,
  CreatedIntegrationKey,
  IntegrationKeyDto,
  IntegrationKeyInput,
  EarningsReport,
  MenuCategoryInput,
  MenuItemInput,
  OrderDto,
  OrderStatus,
  PanelMenu,
  PanelMenuCategory,
  PanelMenuItem,
  ReportPeriod,
  RestaurantAuthResponse,
  RestaurantLoginRequest,
  RestaurantSessionDto,
  RestaurantSettingsInput,
  RestaurantSignupRequest,
  RestaurantSummary,
  RestaurantTerms,
} from "@uff/shared";
import { imageSrc } from "@uff/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

/** API'nin verdiği fotoğraf adresini (ör. "/api/images/..") tam adrese çevirir. */
export const photoUrl = (url: string | null | undefined) => imageSrc(API_URL, url);

const TOKEN_KEY = "uff:panelToken";

/** Panel oturum token'ı (tarayıcıda saklanır). */
export const session = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/** Oturum düştüğünde (401) çağrılır; panel giriş ekranına döner. */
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
  if (res.status === 401 && token && !path.startsWith("/auth/restaurant/login")) {
    session.clear();
    onUnauthorized?.();
  }
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "Bir şeyler ters gitti");
  return body as T;
}

const image = (blob: Blob): RequestInit => ({
  method: "PUT",
  body: blob,
  headers: { "Content-Type": blob.type || "image/jpeg" },
});

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const api = {
  settings: () => call<PlatformSettingsDto>("/settings"),
  forgotPassword: (login: string) =>
    call<ForgotPasswordResponse>("/auth/password/forgot", json("POST", { login, account: "restaurant" })),
  resetPassword: (login: string, code: string, newPassword: string) =>
    call<{ ok: true }>("/auth/password/reset", json("POST", { login, account: "restaurant", code, newPassword })),
  terms: () => call<RestaurantTerms>("/auth/restaurant/terms"),
  signup: (input: RestaurantSignupRequest) =>
    call<RestaurantAuthResponse>("/auth/restaurant/signup", json("POST", input)),
  login: (input: RestaurantLoginRequest) =>
    call<RestaurantAuthResponse>("/auth/restaurant/login", json("POST", input)),
  me: () => call<RestaurantSessionDto>("/auth/restaurant/me"),
  /** Aynı hesaba yeni restoran ekler ve panelde ona geçer */
  addRestaurant: (input: AddRestaurantRequest) =>
    call<RestaurantSessionDto>("/auth/restaurant/restaurants", json("POST", input)),
  /** Şifre değiştirir; diğer cihazlardaki oturumlar kapanır */
  changePassword: (input: ChangePasswordRequest) =>
    call<{ ok: true }>("/auth/restaurant/password", json("POST", input)),
  /** Paneldeki açık restoranı değiştirir */
  switchRestaurant: (restaurantId: string) =>
    call<RestaurantSessionDto>("/auth/restaurant/switch", json("POST", { restaurantId })),
  logout: () => call<{ ok: true }>("/auth/restaurant/logout", { method: "POST" }),

  restaurant: (id: string) => call<RestaurantSummary>(`/restaurants/${id}`),
  updateSettings: (id: string, input: RestaurantSettingsInput) =>
    call<RestaurantSummary>(`/restaurants/${id}`, json("PATCH", input)),
  uploadRestaurantImage: (id: string, blob: Blob) => call<RestaurantSummary>(`/restaurants/${id}/image`, image(blob)),
  removeRestaurantImage: (id: string) => call<RestaurantSummary>(`/restaurants/${id}/image`, { method: "DELETE" }),

  order: (id: string) => call<OrderDto>(`/orders/${id}`),
  activeOrders: (restaurantId: string) => call<OrderDto[]>(`/restaurants/${restaurantId}/orders?scope=active`),
  history: (restaurantId: string, date: string) =>
    call<OrderDto[]>(`/restaurants/${restaurantId}/orders?scope=history&date=${date}`),
  updateStatus: (orderId: string, status: OrderStatus, courier?: CourierDto | null) =>
    call<OrderDto>(`/orders/${orderId}/status`, json("PATCH", { status, ...(courier ? { courier } : {}) })),

  couriers: (restaurantId: string) => call<CourierDto[]>(`/restaurants/${restaurantId}/couriers`),
  setCouriers: (restaurantId: string, couriers: CourierDto[]) =>
    call<CourierDto[]>(`/restaurants/${restaurantId}/couriers`, json("PUT", { couriers })),

  blocks: (restaurantId: string) => call<CustomerBlockDto[]>(`/restaurants/${restaurantId}/blocks`),
  block: (restaurantId: string, orderId: string, reason: string | null) =>
    call<CustomerBlockDto>(`/restaurants/${restaurantId}/blocks`, json("POST", { orderId, reason })),
  unblock: (restaurantId: string, blockId: string) =>
    call<{ id: string }>(`/restaurants/${restaurantId}/blocks/${blockId}`, { method: "DELETE" }),

  /** Kazançlar kilidi: durum, şifreyle açma, yeniden kilitleme */
  earningsAccess: () => call<EarningsAccessDto>("/auth/restaurant/earnings-access"),
  unlockEarnings: (password: string) =>
    call<EarningsAccessDto>("/auth/restaurant/earnings-access", json("POST", { password })),
  lockEarnings: () => call<EarningsAccessDto>("/auth/restaurant/earnings-access/lock", { method: "POST" }),
  earnings: (restaurantId: string, period: ReportPeriod, date: string) =>
    call<EarningsReport>(`/restaurants/${restaurantId}/earnings?period=${period}&date=${date}`),

  menu: (restaurantId: string) => call<PanelMenu>(`/restaurants/${restaurantId}/menu`),
  createCategory: (restaurantId: string, input: MenuCategoryInput) =>
    call<PanelMenuCategory>(`/restaurants/${restaurantId}/menu/categories`, json("POST", input)),
  updateCategory: (id: string, input: Partial<MenuCategoryInput>) =>
    call<PanelMenuCategory>(`/menu/categories/${id}`, json("PATCH", input)),
  deleteCategory: (id: string) => call<{ id: string }>(`/menu/categories/${id}`, { method: "DELETE" }),
  createItem: (restaurantId: string, input: MenuItemInput) =>
    call<PanelMenuItem>(`/restaurants/${restaurantId}/menu/items`, json("POST", input)),
  updateItem: (id: string, input: Partial<MenuItemInput>) =>
    call<PanelMenuItem>(`/menu/items/${id}`, json("PATCH", input)),
  uploadItemImage: (id: string, blob: Blob) => call<PanelMenuItem>(`/menu/items/${id}/image`, image(blob)),
  removeItemImage: (id: string) => call<PanelMenuItem>(`/menu/items/${id}/image`, { method: "DELETE" }),
  deleteItem: (id: string) => call<{ id: string }>(`/menu/items/${id}`, { method: "DELETE" }),

  reviews: (restaurantId: string) => call<ReviewsPage>(`/restaurants/${restaurantId}/panel/reviews`),
  reply: (reviewId: string, reply: string) => call<ReviewDto>(`/reviews/${reviewId}/reply`, json("POST", { reply })),
  removeReply: (reviewId: string) => call<ReviewDto>(`/reviews/${reviewId}/reply`, { method: "DELETE" }),

  campaigns: (restaurantId: string) => call<CampaignDto[]>(`/restaurants/${restaurantId}/campaigns`),
  createCampaign: (restaurantId: string, input: CampaignInput) =>
    call<CampaignDto>(`/restaurants/${restaurantId}/campaigns`, json("POST", input)),
  updateCampaign: (id: string, input: Partial<CampaignInput>) =>
    call<CampaignDto>(`/campaigns/${id}`, json("PATCH", input)),
  deleteCampaign: (id: string) => call<{ id: string }>(`/campaigns/${id}`, { method: "DELETE" }),

  packages: (restaurantId: string) => call<SurprisePackageDto[]>(`/restaurants/${restaurantId}/surprise-packages`),
  createPackage: (restaurantId: string, input: SurprisePackageInput) =>
    call<SurprisePackageDto>(`/restaurants/${restaurantId}/surprise-packages`, json("POST", input)),
  cancelPackage: (id: string) => call<SurprisePackageDto>(`/surprise-packages/${id}/cancel`, { method: "POST" }),

  assistantStatus: (restaurantId: string) => call<AssistantStatus>(`/restaurants/${restaurantId}/assistant`),
  assistant: (restaurantId: string, input: AssistantRequest) =>
    call<AssistantResponse>(`/restaurants/${restaurantId}/assistant`, json("POST", input)),

  integrations: () => call<IntegrationKeyDto[]>("/restaurant/integrations"),
  createIntegration: (input: IntegrationKeyInput) =>
    call<CreatedIntegrationKey>("/restaurant/integrations", json("POST", input)),
  updateIntegration: (id: string, input: Partial<IntegrationKeyInput>) =>
    call<IntegrationKeyDto>(`/restaurant/integrations/${id}`, json("PATCH", input)),
  deleteIntegration: (id: string) => call<{ ok: true }>(`/restaurant/integrations/${id}`, { method: "DELETE" }),
  testIntegration: (id: string) =>
    call<{ ok: boolean; status: number | null; error: string | null }>(`/restaurant/integrations/${id}/test`, {
      method: "POST",
    }),
};
