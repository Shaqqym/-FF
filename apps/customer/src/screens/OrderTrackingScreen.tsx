import { useEffect, useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { io } from 'socket.io-client';
import {
  ORDER_STATUS_LABELS_TR,
  PAYMENT_METHOD_LABELS_TR,
  SocketEvents,
  canCustomerCancel,
  formatTRY,
  type OrderDto,
  type OrderStatus,
  type OrderStatusChangedEvent,
} from '@uff/shared';
import { API_URL, api } from '../api';
import { Button, ErrorView, Header, Loading, SecondaryButton } from '../components';
import { formatOrderTime } from '../format';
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
}: {
  orderId: string;
  onBack: () => void;
  onReorder: (order: OrderDto) => Promise<void>;
  /** Durum değişince Siparişlerim listesini tazelemek için */
  onChanged?: () => void;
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

  async function cancel() {
    setActionError(null);
    setCancelling(true);
    try {
      setData(await api.cancelOrder(orderId));
      setConfirmCancel(false);
      onChanged?.();
    } catch (e) {
      setActionError((e as Error).message);
      void reload();
    } finally {
      setCancelling(false);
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
            <Text style={[ui.title, closed && { color: colors.danger }]}>
              {ORDER_STATUS_LABELS_TR[order.status]}
            </Text>
            <Text style={ui.muted}>{STEP_HINTS[order.status]}</Text>
          </View>

          <CountdownCard order={order} />

          {order.status === 'ON_THE_WAY' && courierPhone ? (
            <Button
              label={`🛵 Kuryeyi ara${order.courierName ? ` (${order.courierName})` : ''}`}
              onPress={() => void Linking.openURL(`tel:${courierPhone}`)}
            />
          ) : null}
          {!phone && !finished ? (
            <Text style={ui.muted}>Restoran telefon numarası eklememiş.</Text>
          ) : null}
          {phone && !finished ? (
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

          {!closed ? (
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
            ) : null}
            {order.campaignDiscount ? (
              <Text style={{ color: colors.success }}>
                🏷️ {order.campaignTitle ?? 'Kampanya'} −{formatTRY(order.campaignDiscount)}
              </Text>
            ) : null}
            {order.pointsDiscount ? (
              <Text style={{ color: colors.success }}>
                👛 {order.pointsUsed} puan −{formatTRY(order.pointsDiscount)}
              </Text>
            ) : null}
            <Text style={{ fontWeight: '700', marginTop: 4 }}>
              {order.campaignDiscount || order.pointsDiscount ? 'Kapıda ödenecek' : 'Toplam'}{' '}
              {formatTRY(order.total)}
            </Text>
            <Text style={ui.muted}>{PAYMENT_METHOD_LABELS_TR[order.paymentMethod]}</Text>
            <Text style={ui.muted}>
              📍 Teslimat: {order.deliveryArea ? `${order.deliveryArea}, ` : ''}
              {order.deliveryAddress}
            </Text>
            {order.note ? <Text style={ui.muted}>Not: {order.note}</Text> : null}
          </View>

          {actionError ? <Text style={ui.error}>{actionError}</Text> : null}


          {customer && canCustomerCancel(order.status) ? (
            confirmCancel ? (
              <View style={[ui.card, { gap: 10 }]}>
                <Text style={ui.h2}>Sipariş iptal edilsin mi?</Text>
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
                label="Siparişi iptal et"
                danger
                onPress={() => setConfirmCancel(true)}
              />
            )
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
