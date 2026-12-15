/**
 * Sipariş yaşam döngüsü. Teslimatı restoranın kendi kuryesi yapar,
 * bu yüzden "kurye atandı" gibi platform kuryesi adımları yok.
 */
export const OrderStatus = {
  PENDING: 'PENDING', // müşteri verdi, restoran onayı bekleniyor
  ACCEPTED: 'ACCEPTED', // restoran kabul etti
  PREPARING: 'PREPARING',
  ON_THE_WAY: 'ON_THE_WAY', // restoranın kuryesi yolda
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
  REJECTED: 'REJECTED', // restoran reddetti
} as const;

export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const ORDER_STATUS_LABELS_TR: Record<OrderStatus, string> = {
  PENDING: 'Onay bekliyor',
  ACCEPTED: 'Onaylandı',
  PREPARING: 'Hazırlanıyor',
  ON_THE_WAY: 'Yolda',
  DELIVERED: 'Teslim edildi',
  CANCELLED: 'İptal edildi',
  REJECTED: 'Restoran reddetti',
};

/** Socket.IO üzerinden yayınlanan olay adları */
export const SocketEvents = {
  ORDER_CREATED: 'order:created',
  ORDER_STATUS_CHANGED: 'order:status-changed',
} as const;

/** Sipariş hâlâ sürüyor mu (restoran panelinde "aktif" listede görünür) */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.ON_THE_WAY,
];

/**
 * Restoranın bir siparişi hangi duruma geçirebileceği.
 * Teslim edilen, iptal edilen ve reddedilen siparişler kapanmıştır.
 */
export const RESTAURANT_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  // Restoran paneli onaylayınca sipariş doğrudan "Hazırlanıyor"a geçer
  PENDING: [OrderStatus.PREPARING, OrderStatus.ACCEPTED, OrderStatus.REJECTED],
  ACCEPTED: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  PREPARING: [OrderStatus.ON_THE_WAY, OrderStatus.CANCELLED],
  ON_THE_WAY: [OrderStatus.DELIVERED],
  DELIVERED: [],
  CANCELLED: [],
  REJECTED: [],
};

export function canRestaurantTransition(from: OrderStatus, to: OrderStatus): boolean {
  return RESTAURANT_STATUS_TRANSITIONS[from].includes(to);
}

/**
 * Restoran panelinde her durumda gösterilen butonlar (sırasıyla).
 * Akış: Onay bekliyor → Hazırlanıyor → Yolda → Teslim edildi.
 */
export const RESTAURANT_PANEL_ACTIONS: Record<
  OrderStatus,
  readonly { status: OrderStatus; label: string; destructive?: boolean }[]
> = {
  PENDING: [
    { status: OrderStatus.PREPARING, label: 'Onayla' },
    { status: OrderStatus.REJECTED, label: 'Reddet', destructive: true },
  ],
  ACCEPTED: [
    { status: OrderStatus.PREPARING, label: 'Hazırlamaya başla' },
    { status: OrderStatus.CANCELLED, label: 'İptal et', destructive: true },
  ],
  PREPARING: [
    { status: OrderStatus.ON_THE_WAY, label: 'Yola çıktı' },
    { status: OrderStatus.CANCELLED, label: 'İptal et', destructive: true },
  ],
  ON_THE_WAY: [{ status: OrderStatus.DELIVERED, label: 'Teslim edildi' }],
  DELIVERED: [],
  CANCELLED: [],
  REJECTED: [],
};

/** Restoran panelindeki butonların yazısı */
export const ORDER_ACTION_LABELS_TR: Partial<Record<OrderStatus, string>> = {
  ACCEPTED: 'Onayla',
  REJECTED: 'Reddet',
  PREPARING: 'Hazırlamaya başla',
  ON_THE_WAY: 'Kuryeye verildi',
  DELIVERED: 'Teslim edildi',
  CANCELLED: 'İptal et',
};

/** Müşteri siparişini verdikten sonra bu kadar dakika içinde iptal edebilir. */
export const CUSTOMER_CANCEL_WINDOW_MINUTES = 3;

/**
 * Müşteri iptal süresinin bittiği an (ms). Online ödemede süre ödeme
 * alındığında başlar (sunucu createdAt'i ödeme anına çeker).
 */
export function customerCancelDeadline(order: { createdAt: string | Date }): number {
  return new Date(order.createdAt).getTime() + CUSTOMER_CANCEL_WINDOW_MINUTES * 60_000;
}

/**
 * Müşteri siparişini ilk CUSTOMER_CANCEL_WINDOW_MINUTES dakika içinde,
 * kurye yola çıkmadıysa iptal edebilir; sonra iptal edemez.
 * (Eski uygulamalar yalnızca durumu gönderir: onay beklerken izin verilir.)
 */
export function canCustomerCancel(
  order: OrderStatus | { status: OrderStatus; createdAt: string | Date },
  now = Date.now(),
): boolean {
  if (typeof order === 'string') return order === OrderStatus.PENDING;
  const open =
    order.status === OrderStatus.PENDING ||
    order.status === OrderStatus.ACCEPTED ||
    order.status === OrderStatus.PREPARING;
  return open && now < customerCancelDeadline(order);
}
