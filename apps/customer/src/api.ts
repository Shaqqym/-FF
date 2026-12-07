import type {
  CreateOrderRequest,
  CustomerAuthResponse,
  CustomerDto,
  CustomerLoginRequest,
  CustomerSignupRequest,
  OrderDto,
  RestaurantDetail,
  RestaurantSummary,
} from '@uff/shared';

/**
 * API adresi. Telefonda Expo Go ile denerken bilgisayarın yerel ağ IP'si
 * verilmeli, ör. EXPO_PUBLIC_API_URL=http://192.168.1.20:3000
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** Giriş yapılmışsa her isteğe eklenen müşteri token'ı (session.tsx ayarlar) */
let authToken: string | null = null;
/** Oturum sunucuda geçersizleşirse (401) haber verilir */
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError('Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && authToken && !path.startsWith('/auth/customer/login'))
      onUnauthorized?.();
    const message = typeof body?.message === 'string' ? body.message : 'Bir şeyler ters gitti';
    throw new ApiError(message, res.status);
  }
  return body as T;
}

const post = <T>(path: string, body?: unknown) =>
  call<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  restaurants: (city: string) =>
    call<RestaurantSummary[]>(`/restaurants?city=${encodeURIComponent(city)}`),
  restaurant: (id: string) => call<RestaurantDetail>(`/restaurants/${id}`),
  createOrder: (body: CreateOrderRequest) => post<OrderDto>('/orders', body),
  order: (id: string) => call<OrderDto>(`/orders/${id}`),
  myOrders: () => call<OrderDto[]>('/me/orders'),
  cancelOrder: (id: string) => post<OrderDto>(`/orders/${id}/cancel`),

  signup: (body: CustomerSignupRequest) =>
    post<CustomerAuthResponse>('/auth/customer/signup', body),
  login: (body: CustomerLoginRequest) => post<CustomerAuthResponse>('/auth/customer/login', body),
  me: () => call<CustomerDto>('/auth/customer/me'),
  updateMe: (name: string) =>
    call<CustomerDto>('/auth/customer/me', { method: 'PATCH', body: JSON.stringify({ name }) }),
  logout: () => post<{ ok: true }>('/auth/customer/logout'),
};
