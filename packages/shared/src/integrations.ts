/**
 * Dış entegrasyon API'si (sipariş birleştirici / adisyon / POS programları).
 * Programlar restoranın panelden oluşturduğu API anahtarıyla
 * /api/integration/v1 uçlarına bağlanır; yeni sipariş ve durum değişiklikleri
 * webhook ile gönderilir, ayrıca olay listesi sorgulanabilir.
 * Belge: docs/ENTEGRASYON.md. Tutarlar kuruş (tam sayı).
 */
import type { Kurus } from './money.js';
import type { OrderStatus } from './orders.js';
import type { PaymentMethod, PaymentStatus } from './payments.js';

export const INTEGRATION_API_VERSION = 'v1';

/** API anahtarlarının başı (log'larda ve panelde tanımak için) */
export const INTEGRATION_KEY_PREFIX = 'uff_live_';

/** Restoran başına en fazla etkin anahtar */
export const MAX_INTEGRATION_KEYS = 5;

export const IntegrationEventType = {
  /** Yeni sipariş restorana düştü (online ödemede ödeme alındıktan sonra) */
  ORDER_CREATED: 'order.created',
  /** Sipariş durumu değişti (onay, yolda, teslim, iptal, ret) */
  ORDER_STATUS_CHANGED: 'order.status_changed',
  /** Online ödemenin iade durumu değişti */
  ORDER_REFUND_UPDATED: 'order.refund_updated',
} as const;
export type IntegrationEventType =
  (typeof IntegrationEventType)[keyof typeof IntegrationEventType];

/** Programların kullandığı sabit sipariş biçimi (iç modelden bağımsız) */
export interface IntegrationOrder {
  id: string;
  /** Müşteri ve restoranın konuşurken kullandığı kısa numara */
  code: string;
  platform: 'UFF';
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  onTheWayAt: string | null;
  deliveredAt: string | null;
  /** CANCELLED / REJECTED olduysa o an */
  cancelledAt: string | null;
  /** Restoranın tahmini hazırlama ve teslim süresi (dakika) */
  prepMinutes: number;
  etaMinutes: number;
  customer: {
    name: string;
    /** Restoran bu anahtar için telefon paylaşımını kapattıysa null */
    phone: string | null;
    address: string;
    area: string | null;
  };
  note: string | null;
  courier: { name: string; phone: string | null } | null;
  items: {
    id: string;
    menuItemId: string | null;
    name: string;
    quantity: number;
    unitPrice: Kurus;
    total: Kurus;
  }[];
  payment: {
    method: PaymentMethod;
    status: PaymentStatus;
    /** Online kartla ödendi (kapıda tahsilat yapılmayacak) */
    paidOnline: boolean;
    /** Kapıda alınacak tutar (online ödemede 0) */
    collectOnDelivery: Kurus;
    refundedAt: string | null;
  };
  amounts: {
    /** Ürünler toplamı */
    subtotal: Kurus;
    deliveryFee: Kurus;
    /** Restoranın kampanya indirimi (restoran karşılar) */
    campaignDiscount: Kurus;
    campaignTitle: string | null;
    /** ÜFFpara ile ödenen kısım (ÜFF karşılar, restorana ödenir) */
    platformDiscount: Kurus;
    /** Müşterinin ödediği / ödeyeceği tutar */
    total: Kurus;
    /** Restoranın brüt geliri = total + platformDiscount */
    restaurantRevenue: Kurus;
    commissionPercent: number;
    /** ÜFF komisyonu (ürün tutarı üzerinden, teslimat hariç) */
    commission: Kurus;
    /** Restorana kalan = restaurantRevenue - commission */
    restaurantNet: Kurus;
  };
}

export interface IntegrationEvent {
  /** Artan olay numarası; ?after= ile kaldığı yerden okunur */
  id: number;
  type: IntegrationEventType;
  createdAt: string;
  orderId: string;
  order: IntegrationOrder;
}

export interface IntegrationEventsPage {
  events: IntegrationEvent[];
  /** Bir sonraki istekte after= olarak verilecek değer */
  nextAfter: number;
  hasMore: boolean;
}

export interface IntegrationEarnings {
  period: 'day' | 'week' | 'month';
  startDate: string;
  endDate: string;
  deliveredCount: number;
  cancelledCount: number;
  rejectedCount: number;
  revenue: Kurus;
  subtotal: Kurus;
  deliveryFee: Kurus;
  campaignDiscount: Kurus;
  platformDiscount: Kurus;
  commission: Kurus;
  net: Kurus;
  /** ÜFF üzerinden ödenen kısım (online ödemeler + ÜFFpara); ÜFF restorana aktarır */
  paidViaUff: Kurus;
  /** Kapıda nakit/kart ile restoranın kendi aldığı */
  collectedOnDelivery: Kurus;
  refundedCount: number;
  refundedTotal: Kurus;
}

export interface IntegrationRestaurant {
  id: string;
  name: string;
  isOpen: boolean;
  prepMinutes: number;
  etaMinutes: number;
  busyExtraMinutes: number;
}

/** Panel: entegrasyon anahtarı (anahtarın kendisi yalnızca oluşturulunca gösterilir) */
export interface IntegrationKeyDto {
  id: string;
  name: string;
  keyPreview: string;
  webhookUrl: string | null;
  sharePhone: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  lastWebhookAt: string | null;
  lastWebhookError: string | null;
}

export interface CreatedIntegrationKey extends IntegrationKeyDto {
  apiKey: string;
  /** Webhook imzasını doğrulamak için gizli anahtar */
  webhookSecret: string;
}

export interface IntegrationKeyInput {
  name: string;
  webhookUrl?: string | null;
  sharePhone?: boolean;
}
