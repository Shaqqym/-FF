import { useEffect } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { io } from 'socket.io-client';
import {
  ORDER_STATUS_LABELS_TR,
  PAYMENT_METHOD_LABELS_TR,
  SocketEvents,
  formatTRY,
  type OrderStatus,
  type OrderStatusChangedEvent,
} from '@uff/shared';
import { API_URL, api } from '../api';
import { ErrorView, Header, Loading } from '../components';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';

const STEPS: OrderStatus[] = ['PENDING', 'ACCEPTED', 'PREPARING', 'ON_THE_WAY', 'DELIVERED'];

const STEP_HINTS: Partial<Record<OrderStatus, string>> = {
  PENDING: 'Restoranın siparişini onaylaması bekleniyor.',
  ACCEPTED: 'Restoran siparişini onayladı.',
  PREPARING: 'Siparişin hazırlanıyor.',
  ON_THE_WAY: 'Kurye yolda, kapıda ödemeyi hazır tut.',
  DELIVERED: 'Afiyet olsun!',
  REJECTED: 'Restoran bu siparişi şu an karşılayamıyor. Ücret alınmadı.',
  CANCELLED: 'Sipariş iptal edildi. Ücret alınmadı.',
};

export function OrderTrackingScreen({ orderId, onBack }: { orderId: string; onBack: () => void }) {
  const {
    data: order,
    error,
    loading,
    reload,
    setData,
  } = useAsync(() => api.order(orderId), [orderId]);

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
      if (e.orderId === orderId) setData((o) => (o ? { ...o, status: e.status } : o));
    });
    return () => {
      socket.close();
    };
  }, [orderId, setData]);

  return (
    <View style={ui.screen}>
      <Header title="Sipariş takibi" onBack={onBack} />
      {loading && !order ? (
        <Loading />
      ) : error && !order ? (
        <ErrorView message={error} onRetry={reload} />
      ) : order ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
          <View style={[ui.card, { gap: 6 }]}>
            <Text style={ui.muted}>Sipariş no: {order.code}</Text>
            <Text style={ui.title}>{ORDER_STATUS_LABELS_TR[order.status]}</Text>
            <Text style={ui.muted}>{STEP_HINTS[order.status]}</Text>
          </View>

          {order.status !== 'REJECTED' && order.status !== 'CANCELLED' ? (
            <View style={[ui.card, { gap: 12 }]}>
              {STEPS.map((step, i) => {
                const reached = STEPS.indexOf(order.status) >= i;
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
            {order.items.map((i) => (
              <Text key={i.id}>
                {i.quantity} × {i.name}
              </Text>
            ))}
            <Text style={{ fontWeight: '700', marginTop: 4 }}>Toplam {formatTRY(order.total)}</Text>
            <Text style={ui.muted}>{PAYMENT_METHOD_LABELS_TR[order.paymentMethod]}</Text>
            <Text style={ui.muted}>{order.deliveryAddress}</Text>
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}
