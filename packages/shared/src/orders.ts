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

/** Müşteri siparişini yalnızca restoran onaylamadan iptal edebilir. */
export function canCustomerCancel(status: OrderStatus): boolean {
  return status === OrderStatus.PENDING;
}
