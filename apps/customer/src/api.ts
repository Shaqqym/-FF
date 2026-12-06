import type {
  CreateOrderRequest,
  OrderDto,
  RestaurantDetail,
  RestaurantSummary,
} from '@uff/shared';

/**
 * API adresi. Telefonda Expo Go ile denerken bilgisayarın yerel ağ IP'si
 * verilmeli, ör. EXPO_PUBLIC_API_URL=http://192.168.1.20:3000
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

export class ApiError extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiError('Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message = typeof body?.message === 'string' ? body.message : 'Bir şeyler ters gitti';
    throw new ApiError(message);
  }
  return body as T;
}

export const api = {
  restaurants: (city: string) =>
    call<RestaurantSummary[]>(`/restaurants?city=${encodeURIComponent(city)}`),
  restaurant: (id: string) => call<RestaurantDetail>(`/restaurants/${id}`),
  createOrder: (body: CreateOrderRequest) =>
    call<OrderDto>('/orders', { method: 'POST', body: JSON.stringify(body) }),
  order: (id: string) => call<OrderDto>(`/orders/${id}`),
};
