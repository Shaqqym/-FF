import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import {
  PAYMENT_RETURN_URL,
  type OrderDto,
  type OrderStatus,
  type PaymentConfigDto,
} from '@uff/shared';
import { api } from './api';

let configCache: Promise<PaymentConfigDto> | null = null;

/** Sunucuda online kartla ödeme açık mı (hata olursa kapalı sayılır) */
export function paymentConfig(): Promise<PaymentConfigDto> {
  configCache ??= api.paymentConfig().catch(() => {
    configCache = null;
    return { onlineCard: false, sandbox: false };
  });
  return configCache;
}

/**
 * iyzico ödeme sayfasını uygulama içi tarayıcıda açar; sayfa kapanınca
 * (ödeme bitince sunucu uff://odeme adresine yönlendirir) sonucu sunucuya sorar.
 * Kart bilgisi ÜFF'ye hiç gelmez.
 */
export async function payOnline(orderId: string): Promise<OrderDto> {
  const { paymentPageUrl } = await api.startPayment(orderId);
  if (Platform.OS === 'web') {
    // Web'de yeni sekmede açılır; müşteri dönünce "Ödemeyi kontrol et"e basar
    await WebBrowser.openBrowserAsync(paymentPageUrl);
    return api.checkPayment(orderId);
  }
  await WebBrowser.openAuthSessionAsync(paymentPageUrl, PAYMENT_RETURN_URL);
  return api.checkPayment(orderId);
}

/** Online ödemesi beklenen sipariş (restoran henüz görmedi) */
export const awaitingPayment = (o: Pick<OrderDto, 'paymentStatus'>) =>
  o.paymentStatus === 'AWAITING';

/** Durum yazısı: ödeme bekleyen / ödenmeden kapanan siparişler için ayrı metin */
export function statusLabel(
  o: Pick<OrderDto, 'paymentStatus' | 'status'>,
  labels: Record<OrderStatus, string>,
): string {
  if (o.paymentStatus === 'AWAITING') return 'Ödeme bekleniyor';
  if (o.paymentStatus === 'UNPAID') return 'Ödenmedi, iptal edildi';
  if (o.paymentStatus === 'REFUND_PENDING') return 'İptal edildi · iade tercihini seç';
  return labels[o.status];
}
