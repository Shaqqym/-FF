import { Pressable, RefreshControl, SectionList, View } from 'react-native';
import { Text } from '../Text';
import {
  ACTIVE_ORDER_STATUSES,
  ORDER_STATUS_LABELS_TR,
  formatTRY,
  type OrderDto,
} from '@uff/shared';
import { Centered, ErrorView, Loading } from '../components';
import { formatOrderTime } from '../format';
import { statusLabel } from '../payment';
import { useSession } from '../session';
import { colors, ui } from '../theme';
import { AuthForm } from './AuthForm';

export function OrdersScreen({
  orders,
  loading,
  error,
  reload,
  onOpen,
}: {
  orders: OrderDto[] | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  onOpen: (id: string) => void;
}) {
  const { customer } = useSession();

  if (!customer) {
    return (
      <View style={[ui.screen, { padding: 16 }]}>
        <AuthForm intro="Siparişlerini görmek için giriş yap." />
      </View>
    );
  }
  if (loading && !orders) return <Loading />;
  if (error && !orders) return <ErrorView message={error} onRetry={reload} />;

  const list = orders ?? [];
  const active = list.filter((o) => ACTIVE_ORDER_STATUSES.includes(o.status));
  const past = list.filter((o) => !ACTIVE_ORDER_STATUSES.includes(o.status));
  const sections = [
    ...(active.length ? [{ title: 'Süren siparişler', data: active }] : []),
    ...(past.length ? [{ title: 'Geçmiş siparişler', data: past }] : []),
  ];

  if (!list.length) {
    return (
      <Centered>
        <Text style={ui.h2}>Henüz siparişin yok</Text>
        <Text style={[ui.muted, { textAlign: 'center' }]}>
          Keşfet sekmesinden bir restoran seçip ilk siparişini ver.
        </Text>
      </Centered>
    );
  }

  return (
    <SectionList
      style={ui.screen}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      sections={sections}
      keyExtractor={(o) => o.id}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
      ListHeaderComponent={<Text style={[ui.title, { marginBottom: 4 }]}>Siparişlerim</Text>}
      renderSectionHeader={({ section }) => (
        <Text style={[ui.h2, { marginTop: 8 }]}>{section.title}</Text>
      )}
      renderItem={({ item: o }) => {
        const isActive = ACTIVE_ORDER_STATUSES.includes(o.status);
        const bad =
          o.status === 'CANCELLED' || o.status === 'REJECTED' || o.paymentStatus === 'AWAITING';
        return (
          <Pressable
            onPress={() => onOpen(o.id)}
            style={[ui.card, { gap: 4 }, isActive && { borderColor: colors.brand }]}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[ui.h2, { flex: 1 }]} numberOfLines={1}>
                {o.restaurant.name}
              </Text>
              <Text style={{ fontWeight: '700' }}>{formatTRY(o.total)}</Text>
            </View>
            <Text style={ui.muted} numberOfLines={1}>
              📍 {o.restaurant.address}
            </Text>
            <Text style={ui.muted} numberOfLines={1}>
              {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
            </Text>
            <Text
              style={{
                fontWeight: '600',
                color: bad ? colors.danger : isActive ? colors.brand : colors.success,
              }}
            >
              {statusLabel(o, ORDER_STATUS_LABELS_TR)} · {formatOrderTime(o.createdAt)}
            </Text>
            {o.status === 'DELIVERED' && !o.reviewed ? (
              <Text style={{ color: colors.brand, fontWeight: '700' }}>
                ⭐ Değerlendir · 🎮 Oyna, ÜFFpara kazan ›
              </Text>
            ) : null}
          </Pressable>
        );
      }}
    />
  );
}
