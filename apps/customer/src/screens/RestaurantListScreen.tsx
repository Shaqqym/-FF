import { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import {
  LAUNCH_CITY,
  ORDER_STATUS_LABELS_TR,
  PACKAGE_SIZE_INFO,
  campaignLabel,
  effectiveTimes,
  formatCountdown,
  formatTRY,
  isPackageLive,
  servesArea,
  type CampaignDto,
  type OrderDto,
  type RestaurantSummary,
  type SurprisePackageDto,
} from '@uff/shared';
import { api, photoUrl } from '../api';
import { AreaPicker, useArea } from '../area';
import { Chip, ErrorView, Loading, useTicker } from '../components';
import { usePlatformSettings } from '../settings';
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
  // Sürpriz paketler ve kampanyalar ana sayfada en üstte
  const deals = useAsync(
    () =>
      Promise.all([
        api.surprisePackages(LAUNCH_CITY.slug).catch(() => [] as SurprisePackageDto[]),
        api.campaigns(LAUNCH_CITY.slug).catch(() => [] as CampaignDto[]),
      ]).then(([packages, campaigns]) => ({ packages, campaigns })),
    [],
  );
  const settings = usePlatformSettings();
  const now = useTicker((deals.data?.packages.length ?? 0) > 0);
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
      // Bölgene teslim edenler, sonra sürpriz paketi ve kampanyası olanlar önce
      .sort(
        (a, b) =>
          Number(serves(b)) - Number(serves(a)) ||
          Number(b.isOpen) - Number(a.isOpen) ||
          Number(!!b.packageCount) - Number(!!a.packageCount) ||
          Number(!!b.campaignCount) - Number(!!a.campaignCount),
      );
  }, [data, query, cuisine, area]);

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const openCount = (data ?? []).filter((r) => r.isOpen).length;
  const byId = new Map((data ?? []).map((r) => [r.id, r]));
  const livePackages = (deals.data?.packages ?? []).filter((p) => isPackageLive(p, now));
  const campaigns = deals.data?.campaigns ?? [];
  const openById = (id: string) => {
    const r = byId.get(id);
    if (r) onOpen(r);
  };
  const servesHere = (r: RestaurantSummary) => !area || servesArea(r.deliveryAreas ?? [], area);

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      data={filtered}
      keyExtractor={(r) => r.id}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => {
            void reload();
            void deals.reload();
          }}
        />
      }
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

          {settings.freeDelivery ? (
            <View
              style={[
                ui.card,
                { backgroundColor: colors.success, borderColor: colors.success, flexDirection: 'row', alignItems: 'center', gap: 10 },
              ]}
            >
              <Text style={{ fontSize: 26 }}>🛵</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>Teslimat ücretsiz!</Text>
                <Text style={{ color: '#fff' }}>ÜFF kampanyası: bütün siparişlerde teslimat ücreti yok.</Text>
              </View>
            </View>
          ) : null}

          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <Text style={[ui.h2, { fontSize: 19 }]}>🎁 Sürpriz paketler</Text>
              {livePackages.length ? (
                <Text style={{ color: colors.danger, fontWeight: '700' }}>{livePackages.length} paket satışta</Text>
              ) : null}
            </View>
            {livePackages.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {livePackages.map((p) => (
                  <PackageCard key={p.id} pkg={p} now={now} onPress={() => openById(p.restaurantId)} />
                ))}
              </ScrollView>
            ) : (
              <View style={[ui.card, { borderColor: '#f79009', borderStyle: 'dashed', gap: 2 }]}>
                <Text style={{ fontWeight: '700' }}>Şu an satışta sürpriz paket yok</Text>
                <Text style={ui.muted}>
                  Restoranlar gün sonunda kalan lezzetleri çok indirimli paketler. Paket açılınca sana bildirim
                  göndeririz 🔔
                </Text>
              </View>
            )}
          </View>

          {campaigns.length ? (
            <View style={{ gap: 8 }}>
              <Text style={[ui.h2, { fontSize: 19 }]}>🏷️ Kampanyalar</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {campaigns.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => openById(c.restaurantId)}
                    style={{
                      width: 220,
                      borderRadius: 14,
                      padding: 14,
                      backgroundColor: colors.brand,
                      gap: 4,
                    }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20 }}>
                      {c.type === 'PERCENT' ? `%${c.value} indirim` : `${formatTRY(c.value)} indirim`}
                    </Text>
                    <Text style={{ color: '#fff', fontWeight: '700' }} numberOfLines={1}>
                      {c.restaurantName}
                    </Text>
                    <Text style={{ color: '#f3d9dd' }} numberOfLines={2}>
                      {c.title} · {campaignLabel(c, formatTRY)}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          <Text style={[ui.h2, { fontSize: 19, marginTop: 4 }]}>🍽 Restoranlar</Text>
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
            {item.topCampaign || item.packageCount ? (
              <View
                style={[
                  { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 10 },
                  cover ? { position: 'absolute', top: 0, left: 0, right: 0 } : null,
                ]}
              >
                {item.topCampaign ? (
                  <Ribbon
                    color={colors.brand}
                    label={`🏷️ ${
                      item.topCampaign.type === 'PERCENT'
                        ? `%${item.topCampaign.value} indirim`
                        : `${formatTRY(item.topCampaign.value)} indirim`
                    }${(item.campaignCount ?? 0) > 1 ? ` +${(item.campaignCount ?? 1) - 1}` : ''}`}
                  />
                ) : null}
                {item.packageCount ? <Ribbon color="#f79009" label={`🎁 ${item.packageCount} sürpriz paket`} /> : null}
              </View>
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
              {item.rating?.count ? (
                <Text style={{ fontWeight: '700', marginTop: 6 }}>
                  <Text style={{ color: '#f79009' }}>★</Text> {item.rating.average.toLocaleString('tr-TR')}{' '}
                  <Text style={ui.muted}>({item.rating.count})</Text>
                </Text>
              ) : null}
              <Text style={[ui.muted, { marginTop: 6 }]}>
                {times.busy ? '🔥 Yoğun · ' : ''}⏱ {times.etaMinutes} dk ·{' '}
                {item.deliveryFee ? (
                  `Teslimat ${formatTRY(item.deliveryFee)}`
                ) : (
                  <Text style={{ color: colors.success, fontWeight: '700' }}>Teslimat ücretsiz</Text>
                )}{' '}
                · Min. {formatTRY(item.minOrderAmount)}
              </Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

function Ribbon({ label, color }: { label: string; color: string }) {
  return (
    <Text
      style={{
        backgroundColor: color,
        color: '#fff',
        fontWeight: '900',
        fontSize: 14,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 5,
        overflow: 'hidden',
      }}
    >
      {label}
    </Text>
  );
}

/** Ana sayfadaki yatay sürpriz paket kartı */
function PackageCard({ pkg, now, onPress }: { pkg: SurprisePackageDto; now: number; onPress: () => void }) {
  const info = PACKAGE_SIZE_INFO[pkg.size ?? 'MEDIUM'];
  const off = Math.round((1 - pkg.price / pkg.originalPrice) * 100);
  const cover = photoUrl(pkg.restaurantImageUrl);
  return (
    <Pressable
      onPress={onPress}
      style={[ui.card, { width: 230, padding: 0, overflow: 'hidden', borderColor: '#f79009', borderWidth: 2 }]}
    >
      {cover ? (
        <Image source={{ uri: cover }} style={{ width: '100%', height: 80, backgroundColor: colors.brandSoft }} resizeMode="cover" />
      ) : null}
      <View style={{ padding: 12, gap: 3 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: '900', color: '#b54708' }}>
            {info.icon} {info.label}
          </Text>
          <Text
            style={{
              backgroundColor: colors.brand,
              color: '#fff',
              fontWeight: '800',
              borderRadius: 999,
              paddingHorizontal: 8,
              overflow: 'hidden',
            }}
          >
            %{off}
          </Text>
        </View>
        <Text style={ui.muted}>{info.portions}</Text>
        <Text style={{ fontWeight: '700' }} numberOfLines={1}>
          {pkg.restaurantName}
        </Text>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Text style={[ui.muted, { textDecorationLine: 'line-through' }]}>{formatTRY(pkg.originalPrice)}</Text>
          <Text style={{ fontWeight: '900', color: colors.brand, fontSize: 17 }}>{formatTRY(pkg.price)}</Text>
        </View>
        <Text style={{ color: colors.danger, fontWeight: '600', fontSize: 12 }}>
          ⏳ {formatCountdown(new Date(pkg.availableUntil).getTime() - now)} · Son {pkg.remaining}
        </Text>
      </View>
    </Pressable>
  );
}
