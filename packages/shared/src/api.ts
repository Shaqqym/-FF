/**
 * API istek ve yanıt tipleri. Müşteri uygulaması, restoran paneli ve API
 * aynı tipleri kullanır. Tutarlar kuruş cinsindendir.
 */
import type { Kurus } from './money.js';
import type { OrderStatus } from './orders.js';
import type { PaymentMethod } from './payments.js';

export interface RestaurantSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cuisines: string[];
  imageUrl: string | null;
  address: string;
  etaMinutes: number;
  minOrderAmount: Kurus;
  deliveryFee: Kurus;
  isOpen: boolean;
}

export interface MenuItemDto {
  id: string;
  name: string;
  description: string | null;
  price: Kurus;
  available: boolean;
}

export interface MenuCategoryDto {
  id: string;
  name: string;
  items: MenuItemDto[];
}

export interface RestaurantDetail extends RestaurantSummary {
  categories: MenuCategoryDto[];
}

export interface CreateOrderItem {
  menuItemId: string;
  quantity: number;
}

export interface CreateOrderRequest {
  restaurantId: string;
  items: CreateOrderItem[];
  paymentMethod: PaymentMethod;
  customerName: string;
  /** 05XXXXXXXXX biçiminde */
  customerPhone: string;
  deliveryAddress: string;
  note?: string;
}

export interface OrderItemDto {
  id: string;
  menuItemId: string;
  name: string;
  quantity: number;
  unitPrice: Kurus;
}

export interface OrderDto {
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  subtotal: Kurus;
  deliveryFee: Kurus;
  total: Kurus;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  restaurant: { id: string; name: string };
  items: OrderItemDto[];
}

export interface UpdateOrderStatusRequest {
  status: OrderStatus;
}

/** ORDER_STATUS_CHANGED olayının içeriği */
export interface OrderStatusChangedEvent {
  orderId: string;
  status: OrderStatus;
}

/** API hata yanıtı; message her zaman Türkçe ve kullanıcıya gösterilebilir */
export interface ApiError {
  statusCode: number;
  message: string;
}

/** Türkiye cep telefonu: 05XXXXXXXXX. Boşluk ve +90 önekini temizler. */
export function normalizeTrPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let local = digits;
  if (digits.length === 12 && digits.startsWith('90')) local = `0${digits.slice(2)}`;
  else if (digits.length === 10) local = `0${digits}`;
  return /^05\d{9}$/.test(local) ? local : null;
}
