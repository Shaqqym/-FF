import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { imageSrc } from '@uff/shared';
import type {
  ChangePasswordRequest,
  CustomerEmailChangeRequest,
  CustomerPhoneChangeRequest,
  CustomerPhoneChangeResponse,
  CustomerPhoneVerifyRequest,
  CustomerPreferences,
  LoginAttemptDto,
  SavedCardsResponse,
  AddressDto,
  AddressInput,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  GameMoveRequest,
  PlatformSettingsDto,
  RefundTarget,
  ResetPasswordRequest,
  SupportTicketDto,
  SupportTicketInput,
  CampaignDto,
  PlatformCampaignDto,
  GameStateDto,
  ReviewDto,
  ReviewInput,
  ReviewsPage,
  SurprisePackageDto,
  WalletDto,
  CreateOrderRequest,
  CustomerAuthResponse,
  CustomerDto,
  CustomerLoginRequest,
  CustomerSignupRequest,
  OrderDto,
  PaymentConfigDto,
  RestaurantDetail,
  StartPaymentResponse,
  RestaurantSummary,
  ReferralSummaryDto,
} from '@uff/shared';

/**
 * API adresi. EXPO_PUBLIC_API_URL verilmişse o kullanılır (yayın sürümü).
 * Geliştirmede API, uygulamanın yüklendiği bilgisayarda 3000 portundadır:
 * telefonda Expo Go ile açınca bilgisayarın yerel ağ IP'si kendiliğinden bulunur.
 */
function defaultApiUrl(): string {
  if (Platform.OS === 'web') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return `http://${host || 'localhost'}:3000`;
  }
  // Expo Go: "192.168.1.20:8081" gibi (uygulamayı sunan bilgisayar)
  const hostUri = Constants.expoConfig?.hostUri ?? '';
  const host = hostUri.split(':')[0];
  return `http://${host || 'localhost'}:3000`;
}

export const API_URL = process.env.EXPO_PUBLIC_API_URL || defaultApiUrl();

/** API'nin verdiği fotoğraf adresini (ör. "/api/images/..") tam adrese çevirir */
export const photoUrl = (url: string | null | undefined) => imageSrc(API_URL, url);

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
  cancelOrder: (id: string, refundTo: RefundTarget = 'CARD') =>
    post<OrderDto>(`/orders/${id}/cancel`, { refundTo }),
  refundChoice: (id: string, refundTo: RefundTarget) =>
    post<OrderDto>(`/orders/${id}/refund-choice`, { refundTo }),
  paymentConfig: () => call<PaymentConfigDto>('/payments/config'),
  startPayment: (orderId: string) => post<StartPaymentResponse>(`/orders/${orderId}/payment`),
  checkPayment: (orderId: string) => post<OrderDto>(`/orders/${orderId}/payment/check`),

  signup: (body: CustomerSignupRequest) =>
    post<CustomerAuthResponse>('/auth/customer/signup', body),
  login: (body: CustomerLoginRequest) => post<CustomerAuthResponse>('/auth/customer/login', body),
  me: () => call<CustomerDto>('/auth/customer/me'),
  updateMe: (name: string) =>
    call<CustomerDto>('/auth/customer/me', { method: 'PATCH', body: JSON.stringify({ name }) }),
  logout: () => post<{ ok: true }>('/auth/customer/logout'),
  acceptKvkk: (version: string) => post<CustomerDto>('/auth/customer/kvkk', { version }),

  campaigns: (city: string) => call<CampaignDto[]>(`/campaigns?city=${encodeURIComponent(city)}`),
  /** ÜFF kampanyaları (yönetim panelinden); restoran verilirse ona uygun olanlar */
  platformCampaigns: (restaurantId?: string) =>
    call<PlatformCampaignDto[]>(
      `/platform-campaigns${restaurantId ? `?restaurantId=${encodeURIComponent(restaurantId)}` : ''}`,
    ),
  checkCoupon: (code: string, restaurantId: string) =>
    post<PlatformCampaignDto>('/platform-campaigns/coupon', { code, restaurantId }),
  surprisePackages: (city: string) =>
    call<SurprisePackageDto[]>(`/surprise-packages?city=${encodeURIComponent(city)}`),
  reviews: (restaurantId: string) => call<ReviewsPage>(`/restaurants/${restaurantId}/reviews`),

  wallet: () => call<WalletDto>('/me/wallet'),
  referral: () => call<ReferralSummaryDto>('/me/referral'),
  game: (orderId: string) => call<GameStateDto>(`/me/orders/${orderId}/game`),
  /** random: sunucu oyunu rastgele seçer (eski sürümler yalnızca kelime bulmacası bilir) */
  startGame: (orderId: string) =>
    post<GameStateDto>(`/me/orders/${orderId}/game/start`, { random: true }),
  gameMove: (orderId: string, move: GameMoveRequest) =>
    post<GameStateDto>(`/me/orders/${orderId}/game/move`, move),
  myReview: (orderId: string) =>
    call<ReviewDto | Record<string, never>>(`/me/orders/${orderId}/review`).then((r) =>
      'id' in r ? (r as ReviewDto) : null,
    ),
  review: (orderId: string, body: ReviewInput) =>
    post<ReviewDto>(`/me/orders/${orderId}/review`, body),

  settings: () => call<PlatformSettingsDto>('/settings'),
  forgotPassword: (body: ForgotPasswordRequest) =>
    post<ForgotPasswordResponse>('/auth/password/forgot', body),
  resetPassword: (body: ResetPasswordRequest) => post<{ ok: true }>('/auth/password/reset', body),

  addresses: () => call<AddressDto[]>('/me/addresses'),
  addAddress: (body: AddressInput) => post<AddressDto>('/me/addresses', body),
  updateAddress: (id: string, body: AddressInput) =>
    call<AddressDto>(`/me/addresses/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteAddress: (id: string) => call<{ id: string }>(`/me/addresses/${id}`, { method: 'DELETE' }),

  registerPush: (token: string, platform: string) =>
    post<{ ok: true }>('/me/push-token', { token, platform }),
  unregisterPush: (token: string) =>
    call<{ ok: true }>('/me/push-token', { method: 'DELETE', body: JSON.stringify({ token }) }),

  changeEmail: (body: CustomerEmailChangeRequest) => post<CustomerDto>('/auth/customer/email', body),
  changePhone: (body: CustomerPhoneChangeRequest) =>
    post<CustomerPhoneChangeResponse>('/auth/customer/phone', body),
  verifyPhone: (body: CustomerPhoneVerifyRequest) =>
    post<CustomerPhoneChangeResponse>('/auth/customer/phone/verify', body),
  changePassword: (body: ChangePasswordRequest) => post<{ ok: true }>('/auth/customer/password', body),
  loginHistory: () => call<LoginAttemptDto[]>('/auth/customer/login-history'),
  /** Hesabı kalıcı olarak siler (App Store / Google Play şartı) */
  deleteAccount: (password: string) => post<{ ok: true }>('/auth/customer/delete-account', { password }),
  updatePreferences: (body: Partial<CustomerPreferences>) =>
    call<CustomerDto>('/auth/customer/preferences', { method: 'PATCH', body: JSON.stringify(body) }),
  savedCards: () => call<SavedCardsResponse>('/customer/cards'),
  deleteCard: (token: string) =>
    call<SavedCardsResponse>(`/customer/cards/${encodeURIComponent(token)}`, { method: 'DELETE' }),

  supportTickets: () => call<SupportTicketDto[]>('/me/support'),
  createTicket: (body: SupportTicketInput) => post<SupportTicketDto>('/me/support', body),
};
