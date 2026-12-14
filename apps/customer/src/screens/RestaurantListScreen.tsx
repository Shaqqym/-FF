import { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import {
  LAUNCH_CITY,
  ORDER_STATUS_LABELS_TR,
  effectiveTimes,
  formatTRY,
  servesArea,
  type OrderDto,
  type RestaurantSummary,
} from '@uff/shared';
import { api, photoUrl } from '../api';
import { AreaPicker, useArea } from '../area';
import { Chip, ErrorView, Loading } from '../components';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';
import { WebFooter } from '../WebFooter';

/** Türkçe büyük/küçük harf ve aksan farkını yok sayan arama anahtarı */
const fold = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i');

export function RestaurantListScreen({
  onOpen,
  activeOrders,
  onOpenOrder,
  cartCount,
  cartRestaurant,
  onOpenCart,
}: {
  onOpen: (r: RestaurantSummary) => void;
  /** Süren siparişler (girişsizse son verilen sipariş) */
  activeOrders: OrderDto[];
  onOpenOrder: (id: string) => void;
  cartCount: number;
  cartRestaurant: RestaurantSummary | null;
  onOpenCart: () => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.restaurants(LAUNCH_CITY.slug), []);
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState<string | null>(null);
  const { area, setArea } = useArea();
  const [picking, setPicking] = useState(false);

  const cuisines = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data ?? []) for (const c of r.cuisines) counts.set(c, (counts.get(c) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [data]);

  const filtered = useMemo(() => {
    const q = fold(query.trim());
    const serves = (r: RestaurantSummary) => !area || servesArea(r.deliveryAreas ?? [], area);
    return (data ?? [])
      .filter(
        (r) =>
          (!cuisine || r.cuisines.includes(cuisine)) &&
          (!q || fold([r.name, r.description ?? '', ...r.cuisines].join(' ')).includes(q)),
      )
      // Bölgene teslim edenler önce
      .sort((a, b) => Number(serves(b)) - Number(serves(a)));
  }, [data, query, cuisine, area]);

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const openCount = (data ?? []).filter((r) => r.isOpen).length;
  const servesHere = (r: RestaurantSummary) => !area || servesArea(r.deliveryAreas ?? [], area);

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      data={filtered}
      keyExtractor={(r) => r.id}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 4 }}>
          <View>
            <Image
              source={require('../../assets/logo.png')}
              style={{ width: 96, height: 65, marginLeft: -6 }}
              resizeMode="contain"
              accessibilityLabel="ÜFF"
            />
            <Text style={ui.muted}>
              {LAUNCH_CITY.name} · {openCount} restoran şu an açık
            </Text>
          </View>

          <Pressable
            onPress={() => setPicking(true)}
            style={[ui.card, { paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }]}
          >
            <Text style={{ fontSize: 18 }}>📍</Text>
            <View style={{ flex: 1 }}>
              <Text style={ui.muted}>Teslimat mahallen</Text>
              <Text style={{ fontWeight: '700' }}>{area ?? 'Mahalleni seç'}</Text>
            </View>
            <Text style={{ color: colors.brand, fontWeight: '700' }}>Değiştir</Text>
          </Pressable>
          <AreaPicker
            visible={picking}
            onClose={() => setPicking(false)}
            onPick={setArea}
            selected={area}
          />

          {activeOrders.map((o) => (
            <Pressable
              key={o.id}
              onPress={() => onOpenOrder(o.id)}
              style={[ui.card, { backgroundColor: colors.brandSoft, borderColor: colors.brand }]}
            >
              <Text style={{ fontWeight: '700', color: colors.brand }}>
                {o.restaurant.name} · {ORDER_STATUS_LABELS_TR[o.status]} ›
              </Text>
              <Text style={ui.muted}>Siparişini takip etmek için dokun</Text>
            </Pressable>
          ))}

          {cartCount > 0 && cartRestaurant ? (
            <Pressable onPress={onOpenCart} style={[ui.card, { borderColor: colors.brand }]}>
              <Text style={{ fontWeight: '700' }}>
                🛒 Sepetinde {cartCount} ürün var · {cartRestaurant.name} ›
              </Text>
            </Pressable>
          ) : null}

          <TextInput
            style={ui.input}
            placeholder="Restoran ya da yemek ara (ör. kebap, pide)"
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          {cuisines.length > 1 ? (
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={cuisines}
              keyExtractor={(c) => c}
              contentContainerStyle={{ gap: 8 }}
              renderItem={({ item: c }) => (
                <Chip
                  label={c}
                  active={cuisine === c}
                  onPress={() => setCuisine(cuisine === c ? null : c)}
                />
              )}
            />
          ) : null}
        </View>
      }
      ListFooterComponent={<WebFooter />}
      ListEmptyComponent={
        <Text style={ui.muted}>
          {data?.length
            ? 'Aramana uyan restoran bulunamadı.'
            : `${LAUNCH_CITY.name}'da henüz restoran yok.`}
        </Text>
      }
      renderItem={({ item }) => {
        const cover = photoUrl(item.imageUrl);
        const times = effectiveTimes(item);
        return (
          <Pressable
            onPress={() => onOpen(item)}
            style={[
              ui.card,
              { padding: 0, overflow: 'hidden' },
              (!item.isOpen || !servesHere(item)) && { opacity: 0.55 },
            ]}
          >
            {cover ? (
              <Image
                source={{ uri: cover }}
                style={{ width: '100%', aspectRatio: 2.4, backgroundColor: colors.brandSoft }}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
            ) : null}
            <View style={{ padding: 16, paddingTop: cover ? 12 : 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[ui.h2, { flex: 1 }]}>{item.name}</Text>
                {!item.isOpen ? (
                  <Text style={[ui.muted, { fontWeight: '700' }]}>Kapalı</Text>
                ) : null}
              </View>
              {item.cuisines.length ? (
                <Text style={ui.muted}>{item.cuisines.join(' · ')}</Text>
              ) : null}
              <Text style={ui.muted} numberOfLines={1}>
                📍 {item.address}
              </Text>
              {!servesHere(item) ? (
                <Text style={[ui.error, { fontWeight: '700' }]}>Mahallene teslimat yapmıyor</Text>
              ) : null}
              {item.rating?.count || item.packageCount || item.campaignCount ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {item.rating?.count ? (
                    <Text style={{ fontWeight: '700' }}>
                      <Text style={{ color: '#f79009' }}>★</Text>{' '}
                      {item.rating.average.toLocaleString('tr-TR')}{' '}
                      <Text style={ui.muted}>({item.rating.count})</Text>
                    </Text>
                  ) : null}
                  {item.packageCount ? (
                    <Badge label={`🎁 ${item.packageCount} sürpriz paket`} />
                  ) : null}
                  {item.campaignCount ? <Badge label="🏷️ Kampanya" /> : null}
                </View>
              ) : null}
              <Text style={[ui.muted, { marginTop: 6 }]}>
                {times.busy ? '🔥 Yoğun · ' : ''}⏱ {times.etaMinutes} dk · Teslimat{' '}
                {item.deliveryFee ? formatTRY(item.deliveryFee) : 'ücretsiz'} · Min.{' '}
                {formatTRY(item.minOrderAmount)}
              </Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

function Badge({ label }: { label: string }) {
  return (
    <Text
      style={{
        backgroundColor: colors.brandSoft,
        color: colors.brand,
        fontWeight: '700',
        fontSize: 12,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
        overflow: 'hidden',
      }}
    >
      {label}
    </Text>
  );
}
