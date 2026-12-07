import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { LAUNCH_CITY, formatTRY, type RestaurantSummary } from '@uff/shared';
import { api } from '../api';
import { ErrorView, Loading } from '../components';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';

export function RestaurantListScreen({
  onOpen,
  activeOrderId,
  onOpenOrder,
}: {
  onOpen: (r: RestaurantSummary) => void;
  activeOrderId: string | null;
  onOpenOrder: (id: string) => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.restaurants(LAUNCH_CITY.slug), []);

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      data={data ?? []}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
      ListHeaderComponent={
        <View style={{ gap: 4, marginBottom: 4 }}>
          <Text style={{ fontSize: 34, fontWeight: '900', color: colors.brand }}>ÜFF</Text>
          <Text style={ui.muted}>{LAUNCH_CITY.name}'nın lezzetleri kapında</Text>
          {activeOrderId ? (
            <Pressable
              onPress={() => onOpenOrder(activeOrderId)}
              style={[
                ui.card,
                { marginTop: 12, backgroundColor: colors.brandSoft, borderColor: colors.brand },
              ]}
            >
              <Text style={{ fontWeight: '700', color: colors.brand }}>
                Son siparişini takip et ›
              </Text>
            </Pressable>
          ) : null}
        </View>
      }
      ListEmptyComponent={<Text style={ui.muted}>Bu şehirde henüz restoran yok.</Text>}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => onOpen(item)}
          style={[ui.card, !item.isOpen && { opacity: 0.55 }]}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={[ui.h2, { flex: 1 }]}>{item.name}</Text>
            {!item.isOpen ? <Text style={[ui.muted, { fontWeight: '700' }]}>Kapalı</Text> : null}
          </View>
          {item.cuisines.length ? <Text style={ui.muted}>{item.cuisines.join(' · ')}</Text> : null}
          <Text style={[ui.muted, { marginTop: 6 }]}>
            {item.etaMinutes} dk · Teslimat{' '}
            {item.deliveryFee ? formatTRY(item.deliveryFee) : 'ücretsiz'} · Min.{' '}
            {formatTRY(item.minOrderAmount)}
          </Text>
        </Pressable>
      )}
    />
  );
}
