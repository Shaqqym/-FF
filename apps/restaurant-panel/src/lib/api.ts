import type { OrderDto, OrderStatus, RestaurantSummary } from "@uff/shared";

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

export const api = {
  restaurants: () => call<RestaurantSummary[]>("/restaurants"),
  restaurant: (id: string) => call<RestaurantSummary>(`/restaurants/${id}`),
  setOpen: (id: string, isOpen: boolean) =>
    call<RestaurantSummary>(`/restaurants/${id}`, { method: "PATCH", body: JSON.stringify({ isOpen }) }),
  order: (id: string) => call<OrderDto>(`/orders/${id}`),
  orders: (restaurantId: string, scope: "active" | "recent") =>
    call<OrderDto[]>(`/restaurants/${restaurantId}/orders?scope=${scope}`),
  updateStatus: (orderId: string, status: OrderStatus) =>
    call<OrderDto>(`/orders/${orderId}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
};
