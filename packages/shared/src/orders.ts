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
