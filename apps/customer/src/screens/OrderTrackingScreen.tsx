import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { Text } from '../Text';
import { io } from 'socket.io-client';
import {
  ONLINE_PAYMENT_TIMEOUT_MINUTES,
  ORDER_STATUS_LABELS_TR,
  PAYMENT_METHOD_LABELS_TR,
  isPrepaid,
  SocketEvents,
  CUSTOMER_CANCEL_WINDOW_MINUTES,
  FREE_DELIVERY_CAMPAIGN_TITLE,
  POINTS_NAME,
  REFUND_CHOICE_HOURS,
  canCustomerCancel,
  customerCancelDeadline,
  formatCountdown,
  formatTRY,
  kurusToPoints,
  type RefundTarget,
  type OrderDto,
  type OrderStatus,
  type OrderStatusChangedEvent,
} from '@uff/shared';
import { API_URL, api } from '../api';
import { Button, ErrorView, Header, Loading, SecondaryButton, useTicker } from '../components';
import { formatOrderTime } from '../format';
import { awaitingPayment, payOnline, statusLabel } from '../payment';
import { useSession } from '../session';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';
import { CountdownCard, GameCard, ReviewCard } from './OrderExtras';

/** Müşteriye gösterilen adımlar (panel onaylayınca doğrudan Hazırlanıyor'a geçer) */
const STEPS: OrderStatus[] = ['PENDING', 'PREPARING', 'ON_THE_WAY', 'DELIVERED'];
const RANK: Record<OrderStatus, number> = {
  PENDING: 0,
  ACCEPTED: 0.5,
  PREPARING: 1,
  ON_THE_WAY: 2,
  DELIVERED: 3,
  CANCELLED: -1,
  REJECTED: -1,
};

const STEP_HINTS: Record<OrderStatus, string> = {
  PENDING: 'Restoranın siparişini onaylaması bekleniyor.',
  ACCEPTED: 'Restoran siparişini onayladı.',
  PREPARING: 'Restoran siparişini onayladı, hazırlanıyor.',
  ON_THE_WAY: 'Kurye yolda, kapıda ödemeyi hazır tut.',
  DELIVERED: 'Afiyet olsun!',
  REJECTED: 'Restoran bu siparişi şu an karşılayamıyor. Ücret alınmadı.',
  CANCELLED: 'Sipariş iptal edildi. Ücret alınmadı.',
};

export function OrderTrackingScreen({
  orderId,
  onBack,
  onReorder,
  onChanged,
  onHelp,
}: {
  orderId: string;
  onBack: () => void;
  onReorder: (order: OrderDto) => Promise<void>;
  /** Durum değişince Siparişlerim listesini tazelemek için */
  onChanged?: () => void;
  /** Yardım merkezini bu siparişle aç */
  onHelp: (orderId: string) => void;
}) {
  const { customer } = useSession();
  const {
    data: order,
    error,
    loading,
    reload,
    setData,
  } = useAsync(() => api.order(orderId), [orderId]);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(false);

  // Durum değişikliklerini canlı dinle; bağlantı koparsa yeniden bağlanınca tazele.
  useEffect(() => {
    const socket = io(`${API_URL}/orders`, { transports: ['websocket'] });
    socket.on('connect', () => {
      socket.emit('join:order', orderId);
      api
        .order(orderId)
        .then(setData)
        .catch(() => undefined);
    });
    socket.on(SocketEvents.ORDER_STATUS_CHANGED, (e: OrderStatusChangedEvent) => {
      if (e.orderId !== orderId) return;
      setData((o) => (o ? { ...o, status: e.status } : o));
      // Geri sayım için onay/yola çıkış zamanlarını da al
      api
        .order(orderId)
        .then(setData)
        .catch(() => undefined);
      onChanged?.();
    });
    return () => {
      socket.close();
    };
  }, [orderId, setData, onChanged]);

  const [refundTo, setRefundTo] = useState<RefundTarget>('CARD');
  const [choosing, setChoosing] = useState<RefundTarget | null>(null);
  const cancelOpen = !!order && order.paymentStatus !== 'AWAITING' && canCustomerCancel(order);
  const now = useTicker(cancelOpen);
  const cancelLeft = order ? formatCountdown(customerCancelDeadline(order) - now) : null;

  async function chooseRefund(to: RefundTarget) {
    setActionError(null);
    setChoosing(to);
    try {
      setData(await api.refundChoice(orderId, to));
      onChanged?.();
    } catch (e) {
      setActionError((e as Error).message);
      void reload();
    } finally {
      setChoosing(null);
    }
  }

  async function cancel() {
    setActionError(null);
    setCancelling(true);
    try {
      setData(await api.cancelOrder(orderId, refundTo));
      setConfirmCancel(false);
      onChanged?.();
    } catch (e) {
      setActionError((e as Error).message);
      void reload();
    } finally {
      setCancelling(false);
    }
  }

  async function pay() {
    setActionError(null);
    setPaying(true);
    try {
      const o = await payOnline(orderId);
      setData(o);
      if (o.paymentStatus === 'AWAITING')
        setActionError('Ödeme tamamlanmadı. Tekrar deneyebilir ya da siparişi iptal edebilirsin.');
      onChanged?.();
    } catch (e) {
      setActionError((e as Error).message);
      void reload();
    } finally {
      setPaying(false);
    }
  }

  async function checkPayment() {
    setActionError(null);
    setChecking(true);
    try {
      const o = await api.checkPayment(orderId);
      setData(o);
      if (o.paymentStatus === 'AWAITING') setActionError('Ödeme henüz görünmüyor.');
      onChanged?.();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }

  async function reorder(o: OrderDto) {
    setActionError(null);
    setReordering(true);
    try {
      await onReorder(o);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setReordering(false);
    }
  }

  const closed = order && RANK[order.status] < 0;
  const awaiting = !!order && awaitingPayment(order);
  const prepaid = !!order && isPrepaid(order);
  const finished = order && (closed || order.status === 'DELIVERED');
  const phone = order?.restaurant.phone;
  const courierPhone = order?.courierPhone;

  return (
    <View style={ui.screen}>
      <Header title="Sipariş takibi" onBack={onBack} />
      {loading && !order ? (
        <Loading />
      ) : error && !order ? (
        <ErrorView message={error} onRetry={reload} />
      ) : order ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
          <View style={[ui.card, { gap: 6 }]}>
            <Text style={ui.muted}>
              Sipariş no: {order.code} · {formatOrderTime(order.createdAt)}
            </Text>
            <Text style={[ui.title, (closed || awaiting) && { color: colors.danger }]}>
              {statusLabel(order, ORDER_STATUS_LABELS_TR)}
            </Text>
            <Text style={ui.muted}>{hint(order)}</Text>
          </View>

          {order.paymentStatus === 'REFUND_PENDING' && customer ? (
            <View style={[ui.card, { gap: 10, borderColor: colors.brand, borderWidth: 2 }]}>
              <Text style={ui.h2}>💸 İadeni nasıl almak istersin?</Text>
              <Text style={ui.muted}>
                Ödediğin {formatTRY(order.total)} iade edilecek. ÜFF Cüzdan'a anında {kurusToPoints(order.total)}{' '}
                {POINTS_NAME} olarak geçer ve sonraki siparişlerinde kullanırsın. Kartına iade bankana göre birkaç iş
                günü sürebilir. {REFUND_CHOICE_HOURS} saat içinde seçmezsen kartına iade edilir.
              </Text>
              <Button
                label={`👛 ÜFF Cüzdan'a aktar (${kurusToPoints(order.total)} ${POINTS_NAME})`}
                loading={choosing === 'WALLET'}
                onPress={() => void chooseRefund('WALLET')}
              />
              <SecondaryButton
                label="💳 Kartıma iade et"
                loading={choosing === 'CARD'}
                onPress={() => void chooseRefund('CARD')}
              />
            </View>
          ) : null}

          {awaiting && customer ? (
            <View style={[ui.card, { gap: 10, borderColor: colors.brand }]}>
              <Text style={ui.h2}>💳 Ödemeni tamamla</Text>
              <Text style={ui.muted}>
                Sipariş, ödeme alınınca restorana iletilir. {ONLINE_PAYMENT_TIMEOUT_MINUTES} dakika
                içinde ödenmezse kendiliğinden iptal olur.
              </Text>
              <Button
                label={`Kartla öde · ${formatTRY(order.total)}`}
                loading={paying}
                onPress={() => void pay()}
              />
              <SecondaryButton
                label="Ödedim, kontrol et"
                loading={checking}
                onPress={() => void checkPayment()}
              />
            </View>
          ) : null}

          {!awaiting ? <CountdownCard order={order} /> : null}

          {order.status === 'ON_THE_WAY' && courierPhone ? (
            <Button
              label={`🛵 Kuryeyi ara${order.courierName ? ` (${order.courierName})` : ''}`}
              onPress={() => void Linking.openURL(`tel:${courierPhone}`)}
            />
          ) : null}
          {!phone && !finished && !awaiting ? (
            <Text style={ui.muted}>Restoran telefon numarası eklememiş.</Text>
          ) : null}
          {phone && !finished && !awaiting ? (
            order.status === 'PREPARING' || order.status === 'ACCEPTED' ? (
              <Button
                label="📞 Restoranı ara"
                onPress={() => void Linking.openURL(`tel:${phone}`)}
              />
            ) : (
              <SecondaryButton
                label={`📞 Restoranı ara (${phone})`}
                onPress={() => void Linking.openURL(`tel:${phone}`)}
              />
            )
          ) : null}

          {customer && order.status === 'DELIVERED' ? (
            <>
              <GameCard orderId={order.id} />
              <ReviewCard orderId={order.id} onSaved={onChanged} />
            </>
          ) : null}

          {!closed && !awaiting ? (
            <View style={[ui.card, { gap: 12 }]}>
              {STEPS.map((step) => {
                const reached = RANK[order.status] >= RANK[step];
                return (
                  <View key={step} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 7,
                        backgroundColor: reached ? colors.brand : colors.border,
                      }}
                    />
                    <Text style={reached ? { fontWeight: '600' } : ui.muted}>
                      {ORDER_STATUS_LABELS_TR[step]}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          <View style={[ui.card, { gap: 6 }]}>
            <Text style={ui.h2}>{order.restaurant.name}</Text>
            <Text style={ui.muted}>🏪 {order.restaurant.address}</Text>
            {order.items.map((i) => (
              <View key={i.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ flex: 1 }}>
                  {i.quantity} × {i.name}
                </Text>
                <Text style={ui.muted}>{formatTRY(i.unitPrice * i.quantity)}</Text>
              </View>
            ))}
            {order.deliveryFee ? (
              <Text style={ui.muted}>Teslimat {formatTRY(order.deliveryFee)}</Text>
            ) : order.deliveryFeeWaived ? (
              <Text style={{ color: colors.success }}>
                🛵 {FREE_DELIVERY_CAMPAIGN_TITLE} −{formatTRY(order.deliveryFeeWaived)}
              </Text>
            ) : null}
            {order.campaignDiscount ? (
              <Text style={{ color: colors.success }}>
                🏷️ {order.campaignTitle ?? 'Kampanya'} −{formatTRY(order.campaignDiscount)}
              </Text>
            ) : null}
            {order.platformDiscount ? (
              <Text style={{ color: colors.success }}>
                🎁 {order.platformCampaignTitle ?? 'ÜFF kampanyası'} −{formatTRY(order.platformDiscount)}
              </Text>
            ) : null}
            {order.platformCashback ? (
              <Text style={{ color: colors.success }}>
                🎁 {order.platformCampaignTitle ?? 'ÜFF kampanyası'}: teslimde +{order.platformCashback} {POINTS_NAME}
              </Text>
            ) : null}
            {order.pointsDiscount ? (
              <Text style={{ color: colors.success }}>
                👛 {order.pointsUsed} {POINTS_NAME} −{formatTRY(order.pointsDiscount)}
              </Text>
            ) : null}
            <Text style={{ fontWeight: '700', marginTop: 4 }}>
              {prepaid
                ? 'Kartla ödendi'
                : order.paymentMethod === 'ONLINE_CARD'
                  ? 'Kartla ödenecek'
                  : order.campaignDiscount || order.pointsDiscount || order.platformDiscount
                    ? 'Kapıda ödenecek'
                    : 'Toplam'}{' '}
              {formatTRY(order.total)}
            </Text>
            <Text style={ui.muted}>{paymentText(order)}</Text>
            <Text style={ui.muted}>
              📍 Teslimat: {order.deliveryArea ? `${order.deliveryArea}, ` : ''}
              {order.deliveryAddress}
            </Text>
            {order.note ? <Text style={ui.muted}>Not: {order.note}</Text> : null}
          </View>

          {actionError ? <Text style={ui.error}>{actionError}</Text> : null}


          {customer && cancelOpen ? (
            confirmCancel ? (
              <View style={[ui.card, { gap: 10 }]}>
                <Text style={ui.h2}>Sipariş iptal edilsin mi?</Text>
                {cancelLeft ? <Text style={ui.muted}>İptal için kalan süre: {cancelLeft}</Text> : null}
                {order.paymentStatus === 'PAID' ? (
                  <View style={{ gap: 8 }}>
                    <Text style={{ fontWeight: '700' }}>İaden nereye yapılsın?</Text>
                    <RefundOption
                      checked={refundTo === 'WALLET'}
                      onPress={() => setRefundTo('WALLET')}
                      title={`👛 ÜFF Cüzdan (${kurusToPoints(order.total)} ${POINTS_NAME}, hemen)`}
                    />
                    <RefundOption
                      checked={refundTo === 'CARD'}
                      onPress={() => setRefundTo('CARD')}
                      title="💳 Kartıma (bankana göre birkaç iş günü)"
                    />
                  </View>
                ) : null}
                <SecondaryButton
                  label="Evet, iptal et"
                  danger
                  loading={cancelling}
                  onPress={() => void cancel()}
                />
                <Button label="Vazgeç" onPress={() => setConfirmCancel(false)} />
              </View>
            ) : (
              <SecondaryButton
                label={`Siparişi iptal et${cancelLeft ? ` (${cancelLeft})` : ''}`}
                danger
                onPress={() => setConfirmCancel(true)}
              />
            )
          ) : null}
          {customer && !cancelOpen && !finished && !awaiting ? (
            <Text style={[ui.muted, { textAlign: 'center' }]}>
              İlk {CUSTOMER_CANCEL_WINDOW_MINUTES} dakika geçtiği için sipariş uygulamadan iptal edilemez. Bir sorun
              varsa restoranı ara ya da bize yaz.
            </Text>
          ) : null}

          {customer && !awaiting ? (
            <SecondaryButton label="💬 Bu siparişle ilgili sorun bildir" onPress={() => onHelp(order.id)} />
          ) : null}

          {finished ? (
            <Button
              label="Aynısını tekrar sipariş et"
              loading={reordering}
              onPress={() => void reorder(order)}
            />
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** Durum açıklaması (online ödemede kapıda ödeme/iade metinleri farklı) */
function hint(order: OrderDto): string {
  if (order.paymentStatus === 'AWAITING')
    return 'Ödemen henüz alınmadı. Sipariş, ödeme alınınca restorana iletilir.';
  if (order.paymentStatus === 'UNPAID')
    return 'Ödeme yapılmadığı için sipariş iptal edildi. Kartından para çekilmedi.';
  if (order.paymentStatus === 'REFUNDED')
    return `${order.status === 'REJECTED' ? 'Restoran bu siparişi şu an karşılayamıyor.' : 'Sipariş iptal edildi.'} Ödediğin tutar kartına iade edildi; bankana göre hesabına geçmesi birkaç iş günü sürebilir.`;
  if (order.paymentStatus === 'REFUND_FAILED')
    return 'Sipariş iptal edildi. İaden işleniyor; ÜFF ekibi ilgileniyor.';
  if (order.paymentStatus === 'REFUND_PENDING')
    return `${order.status === 'REJECTED' ? 'Restoran bu siparişi şu an karşılayamıyor.' : 'Sipariş iptal edildi.'} Aşağıdan iadeni nasıl almak istediğini seç.`;
  if (order.paymentStatus === 'WALLET_REFUNDED')
    return `Sipariş iptal edildi. Ödediğin tutar ÜFF Cüzdan'ına ${kurusToPoints(order.total)} ${POINTS_NAME} olarak eklendi.`;
  if (order.paymentStatus === 'PAID' && order.status === 'ON_THE_WAY')
    return 'Kurye yolda. Ödemen alındı, kapıda ödeme yok.';
  return STEP_HINTS[order.status];
}

function paymentText(order: OrderDto): string {
  switch (order.paymentStatus) {
    case 'PAID':
      return '💳 Online kartla ödendi';
    case 'REFUNDED':
      return '💳 Online ödeme · kartına iade edildi';
    case 'REFUND_FAILED':
      return '💳 Online ödeme · iade işleniyor';
    case 'REFUND_PENDING':
      return '💳 Online ödeme · iade tercihi bekleniyor';
    case 'WALLET_REFUNDED':
      return "💳 Online ödeme · ÜFF Cüzdan'a iade edildi";
    case 'AWAITING':
      return '💳 Online kartla ödenecek';
    case 'UNPAID':
      return '💳 Online ödeme yapılmadı';
    default:
      return PAYMENT_METHOD_LABELS_TR[order.paymentMethod];
  }
}

function RefundOption({ checked, onPress, title }: { checked: boolean; onPress: () => void; title: string }) {
  return (
    <Pressable
      onPress={onPress}
      style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }, checked && { borderColor: colors.brand }]}
    >
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 9,
          borderWidth: 2,
          borderColor: checked ? colors.brand : colors.muted,
          backgroundColor: checked ? colors.brand : 'transparent',
        }}
      />
      <Text style={{ flex: 1 }}>{title}</Text>
    </Pressable>
  );
}
