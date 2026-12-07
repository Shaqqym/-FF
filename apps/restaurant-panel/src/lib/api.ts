import type {
  EarningsReport,
  MenuCategoryInput,
  MenuItemInput,
  OrderDto,
  OrderStatus,
  PanelMenu,
  PanelMenuCategory,
  PanelMenuItem,
  ReportPeriod,
  RestaurantSettingsInput,
  RestaurantSummary,
} from "@uff/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
    });
  } catch {
    throw new Error("Sunucuya ulaşılamadı");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "Bir şeyler ters gitti");
  return body as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const api = {
  restaurants: () => call<RestaurantSummary[]>("/restaurants"),
  restaurant: (id: string) => call<RestaurantSummary>(`/restaurants/${id}`),
  updateSettings: (id: string, input: RestaurantSettingsInput) =>
    call<RestaurantSummary>(`/restaurants/${id}`, json("PATCH", input)),

  order: (id: string) => call<OrderDto>(`/orders/${id}`),
  activeOrders: (restaurantId: string) => call<OrderDto[]>(`/restaurants/${restaurantId}/orders?scope=active`),
  history: (restaurantId: string, date: string) =>
    call<OrderDto[]>(`/restaurants/${restaurantId}/orders?scope=history&date=${date}`),
  updateStatus: (orderId: string, status: OrderStatus) =>
    call<OrderDto>(`/orders/${orderId}/status`, json("PATCH", { status })),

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
  deleteItem: (id: string) => call<{ id: string }>(`/menu/items/${id}`, { method: "DELETE" }),
};
