import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Platform, Pressable, RefreshControl, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Text, TextInput } from '../Text';
import {
  LAUNCH_CITY,
  ORDER_STATUS_LABELS_TR,
  effectiveTimes,
  formatTRY,
  isPackageLive,
  platformCampaignShort,
  platformCampaignsFor,
  servesArea,
  type CampaignDto,
  type OrderDto,
  type PlatformCampaignDto,
  type RestaurantSummary,
  type SurprisePackageDto,
} from '@uff/shared';
import { api, photoUrl } from '../api';
import { AreaPicker, useArea } from '../area';
import { Chip, ErrorView, Loading, useTicker } from '../components';
import { useSession } from '../session';
import { usePlatformSettings } from '../settings';
import { colors, shadow, ui } from '../theme';
import { useAsync } from '../useAsync';
import { WebFooter, WebTrustBar } from '../WebFooter';
import { chunk, useLayout } from '../layout';
import { usePlatformCampaigns } from '../coupon';
import { CoverPromoBar, PromoCarousel } from './Promos';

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
  onOpenDeals,
  onOpenReferral,
}: {
  onOpen: (r: RestaurantSummary) => void;
  /** Süren siparişler (girişsizse son verilen sipariş) */
  activeOrders: OrderDto[];
  onOpenOrder: (id: string) => void;
  cartCount: number;
  cartRestaurant: RestaurantSummary | null;
  onOpenCart: () => void;
  onOpenDeals: () => void;
  onOpenReferral: () => void;
}) {
  // Giriş/çıkışta liste yenilenir (test hesapları test restoranını görür)
  const customerId = useSession().customer?.id ?? null;
  const { data, error, loading, reload } = useAsync(() => api.restaurants(LAUNCH_CITY.slug), [customerId]);
  // Sürpriz paketler ve kampanyalar ana sayfada en üstte
  const deals = useAsync(
    () =>
      Promise.all([
        api.surprisePackages(LAUNCH_CITY.slug).catch(() => [] as SurprisePackageDto[]),
        api.campaigns(LAUNCH_CITY.slug).catch(() => [] as CampaignDto[]),
      ]).then(([packages, campaigns]) => ({ packages, campaigns })),
    [],
  );
  // ÜFF kampanyaları ve açık kuponlar: vitrinde ve restoran kapaklarında
  const platform = usePlatformCampaigns();
  const promosFor = (id: string) => platformCampaignsFor(platform, id);
  const settings = usePlatformSettings();
  const now = useTicker((deals.data?.packages.length ?? 0) > 0, 30_000);
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState<string | null>(null);
  const { area, setArea } = useArea();
  const [picking, setPicking] = useState(false);
  // Web'de geniş ekranda: kenar boşluğu büyür (içerik ortada), kartlar 2-3 sütun olur
  const { pad, columns, wide } = useLayout();

  const cuisines = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data ?? []) for (const c of r.cuisines) counts.set(c, (counts.get(c) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [data]);

  // Bütün restoranlar puana göre (en yüksekten düşüğe)
  const byRating = useMemo(() => [...(data ?? [])].sort(compareByRating), [data]);

  const filtered = useMemo(() => {
    const q = fold(query.trim());
    return byRating.filter(
      (r) =>
        (!cuisine || r.cuisines.includes(cuisine)) &&
        (!q || fold([r.name, r.description ?? '', ...r.cuisines].join(' ')).includes(q)),
    );
  }, [byRating, query, cuisine]);

  // Kartlar satır satır (telefonda 1, bilgisayarda 2-3 sütun); sıra numarası için konum saklanır
  const rows = useMemo(() => chunk(filtered.map((item, index) => ({ item, index })), columns), [filtered, columns]);

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const openCount = (data ?? []).filter((r) => r.isOpen).length;
  const livePackages = (deals.data?.packages ?? []).filter((p) => isPackageLive(p, now));
  const campaigns = deals.data?.campaigns ?? [];
  const servesHere = (r: RestaurantSummary) => !area || servesArea(r.deliveryAreas ?? [], area);
  // Zildeki nokta: satışta paket, kampanya ya da süren sipariş varsa
  const hasNews = livePackages.length > 0 || campaigns.length > 0 || platform.length > 0 || activeOrders.length > 0;

  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={{ padding: 16, paddingHorizontal: pad, gap: wide ? 16 : 12 }}
      data={rows}
      keyExtractor={(row) => row.map((c) => c?.item.id ?? '-').join()}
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
        <View style={{ gap: 12, marginBottom: 4 }}>
          {/* Bordo üst bant: teslimat adresi ve bildirim işareti */}
          <View
            style={{
              backgroundColor: colors.header,
              marginHorizontal: -pad,
              marginTop: -16,
              paddingHorizontal: pad,
              paddingTop: 12,
              paddingBottom: 18,
              borderBottomLeftRadius: 28,
              borderBottomRightRadius: 28,
              gap: 14,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Pressable
                onPress={() => setPicking(true)}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                accessibilityLabel="Teslimat adresini değiştir"
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: 'rgba(255,255,255,0.15)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 18 }}>📍</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.onBrandMuted, fontSize: 12, fontWeight: '600' }}>
                    Teslimat adresi · {LAUNCH_CITY.name}
                  </Text>
                  <Text style={{ color: colors.onBrand, fontWeight: '800', fontSize: 17 }} numberOfLines={1}>
                    {area ?? 'Mahalleni seç'} <Text style={{ fontSize: 13 }}>▾</Text>
                  </Text>
                </View>
              </Pressable>
              {/* Yalnızca işaret: dokunulmaz, buton değil */}
              <View
                accessible
                accessibilityLabel={hasNews ? 'Yeni fırsatlar var' : 'Bildirimler'}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: colors.gold,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 18 }}>🔔</Text>
                {hasNews ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 9,
                      width: 9,
                      height: 9,
                      borderRadius: 5,
                      backgroundColor: colors.danger,
                      borderWidth: 1.5,
                      borderColor: colors.gold,
                    }}
                  />
                ) : null}
              </View>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: colors.input,
                borderRadius: 14,
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ fontSize: 16, color: colors.muted }}>🔍</Text>
              <TextInput
                style={{ flex: 1, paddingVertical: 12, fontSize: 15, color: colors.text }}
                placeholder="Restoran ya da yemek ara"
                placeholderTextColor={colors.muted}
                value={query}
                onChangeText={setQuery}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
            </View>
          </View>
          <AreaPicker
            visible={picking}
            onClose={() => setPicking(false)}
            onPick={setArea}
            selected={area}
          />
          <WebTrustBar />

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

          {/* Bütün restoranlar 2 saniyede bir değişen vitrin */}
          {!query && !cuisine && byRating.length ? (
            <RestaurantCarousel
              restaurants={byRating}
              onOpen={onOpen}
              aspect={wide ? 3.2 : columns > 1 ? 2.6 : 1.9}
              promosFor={promosFor}
            />
          ) : null}

          {!query && !cuisine ? (
            <PromoCarousel campaigns={platform} onOpenDeals={onOpenDeals} onOpenReferral={onOpenReferral} />
          ) : null}

          {settings.freeDelivery || livePackages.length || campaigns.length ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {settings.freeDelivery ? (
                <Pill bg={colors.successSoft} fg={colors.success} label="🛵 Teslimat ücretsiz" />
              ) : null}
              {livePackages.length ? (
                <Pill
                  bg={colors.brandSoft}
                  fg={colors.brand}
                  label={`🎁 ${livePackages.length} sürpriz paket ›`}
                  onPress={onOpenDeals}
                />
              ) : null}
              {campaigns.length ? (
                <Pill
                  bg={colors.brandSoft}
                  fg={colors.brand}
                  label={`🏷️ ${campaigns.length} kampanya ›`}
                  onPress={onOpenDeals}
                />
              ) : null}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 }}>
            <Text style={[ui.h2, { fontSize: 20 }]}>Restoranlar</Text>
            <Text style={[ui.muted, { fontSize: 13 }]}>
              ★ Puana göre · {openCount} açık
            </Text>
          </View>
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
      renderItem={({ item: row }) => (
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {row.map((cell, i) =>
            cell ? (
              <View key={cell.item.id} style={{ flex: 1 }}>
                <RestaurantCard
                  item={cell.item}
                  rank={!query && !cuisine && cell.item.rating?.count ? cell.index + 1 : null}
                  dim={!cell.item.isOpen || !servesHere(cell.item)}
                  servesHere={servesHere(cell.item)}
                  promos={promosFor(cell.item.id)}
                  onPress={() => onOpen(cell.item)}
                />
              </View>
            ) : (
              <View key={`bos-${i}`} style={{ flex: 1 }} />
            ),
          )}
        </View>
      )}
    />
  );
}

/** Puanı yüksek olan önce; eşitse değerlendirme sayısı çok olan; puansızlar sonda */
export function compareByRating(a: RestaurantSummary, b: RestaurantSummary) {
  const ra = a.rating?.count ? a.rating.average : -1;
  const rb = b.rating?.count ? b.rating.average : -1;
  return (
    rb - ra ||
    (b.rating?.count ?? 0) - (a.rating?.count ?? 0) ||
    Number(b.isOpen) - Number(a.isOpen) ||
    a.name.localeCompare(b.name, 'tr')
  );
}

function RatingBadge({ r, light }: { r: RestaurantSummary; light?: boolean }) {
  if (!r.rating?.count)
    return (
      <Text style={{ fontSize: 12, fontWeight: '700', color: light ? colors.onBrandMuted : colors.muted }}>Yeni</Text>
    );
  return (
    <Text style={{ fontWeight: '800', fontSize: 13, color: light ? '#fff' : colors.text }}>
      <Text style={{ color: colors.star }}>★</Text> {r.rating.average.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}
      <Text style={{ fontWeight: '500', color: light ? colors.onBrandMuted : colors.muted }}> ({r.rating.count})</Text>
    </Text>
  );
}

function Pill({ label, bg, fg, onPress }: { label: string; bg: string; fg: string; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }}
    >
      <Text style={{ color: fg, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

const SLIDE_MS = 2000;
/** Alttan yukarı koyulaşan katmanlar (gradyan yerine; ek paket gerektirmez) */
const SHADE_STEPS = [80, 70, 60, 52, 45, 38, 31, 24];

/**
 * Ana sayfa vitrini: bütün restoranlar sırayla, 2 saniyede bir kayar.
 * Kullanıcı elle kaydırınca birkaç saniye durur, sonra devam eder.
 */
function RestaurantCarousel({
  restaurants,
  onOpen,
  aspect,
  promosFor,
}: {
  restaurants: RestaurantSummary[];
  onOpen: (r: RestaurantSummary) => void;
  promosFor: (restaurantId: string) => PlatformCampaignDto[];
  /** Genişlik / yükseklik (bilgisayarda daha basık) */
  aspect: number;
}) {
  const ref = useRef<{ scrollTo: (o: { x: number; animated?: boolean }) => void } | null>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const pausedUntil = useRef(0);
  const count = restaurants.length;

  useEffect(() => {
    if (!width || count < 2) return;
    const t = setInterval(() => {
      if (Date.now() < pausedUntil.current) return;
      setIndex((i) => {
        const next = (i + 1) % count;
        ref.current?.scrollTo({ x: next * width, animated: next !== 0 });
        return next;
      });
    }, SLIDE_MS);
    return () => clearInterval(t);
  }, [width, count]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    setIndex(Math.max(0, Math.min(count - 1, Math.round(e.nativeEvent.contentOffset.x / width))));
  };

  return (
    <View style={{ gap: 8 }}>
      <View
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        style={[{ borderRadius: 22, overflow: 'hidden', backgroundColor: colors.header }, shadow(2)]}
      >
        {width ? (
          <ScrollView
            ref={ref as never}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScrollBeginDrag={() => (pausedUntil.current = Date.now() + 60_000)}
            onScrollEndDrag={() => (pausedUntil.current = Date.now() + 4000)}
            onMomentumScrollEnd={onScrollEnd}
            onScroll={Platform.OS === 'web' ? onScrollEnd : undefined}
            scrollEventThrottle={100}
          >
            {restaurants.map((r) => (
              <CarouselSlide key={r.id} r={r} width={width} aspect={aspect} promo={promosFor(r.id)[0]} onPress={() => onOpen(r)} />
            ))}
          </ScrollView>
        ) : (
          <View style={{ aspectRatio: aspect }} />
        )}
      </View>
      {count > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5 }}>
          {count <= 10 ? (
            restaurants.map((r, i) => (
              <View
                key={r.id}
                style={{
                  width: i === index ? 18 : 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: i === index ? colors.brand : colors.border,
                }}
              />
            ))
          ) : (
            <Text style={[ui.muted, { fontSize: 12, fontWeight: '700' }]}>
              {index + 1} / {count}
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

function CarouselSlide({
  r,
  width,
  aspect,
  promo,
  onPress,
}: {
  r: RestaurantSummary;
  width: number;
  aspect: number;
  promo?: PlatformCampaignDto;
  onPress: () => void;
}) {
  const cover = photoUrl(r.imageUrl);
  const times = effectiveTimes(r);
  return (
    <Pressable onPress={onPress} style={{ width, aspectRatio: aspect }}>
      {cover ? (
        <Image source={{ uri: cover }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" />
      ) : (
        <View style={{ position: 'absolute', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 64, opacity: 0.35 }}>🍽</Text>
        </View>
      )}
      {/* Yazının okunması için alttan koyulaşan katman */}
      {SHADE_STEPS.map((h) => (
        <View
          key={h}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${h}%`, backgroundColor: 'rgba(20,6,9,0.11)' }}
        />
      ))}
      <View style={{ position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Text
          style={{
            backgroundColor: r.isOpen ? colors.success : 'rgba(0,0,0,0.6)',
            color: '#fff',
            fontWeight: '800',
            fontSize: 11,
            borderRadius: 999,
            paddingHorizontal: 9,
            paddingVertical: 4,
            overflow: 'hidden',
          }}
        >
          {r.isOpen ? 'AÇIK' : 'KAPALI'}
        </Text>
        {r.topCampaign ? (
          <Text
            style={{
              backgroundColor: colors.gold,
              color: colors.onGold,
              fontWeight: '800',
              fontSize: 11,
              borderRadius: 999,
              paddingHorizontal: 9,
              paddingVertical: 4,
              overflow: 'hidden',
            }}
          >
            {r.topCampaign.type === 'PERCENT' ? `%${r.topCampaign.value} indirim` : `${formatTRY(r.topCampaign.value)} indirim`}
          </Text>
        ) : null}
        {promo ? (
          <Text
            style={{
              backgroundColor: colors.brand,
              color: colors.gold,
              fontWeight: '900',
              fontSize: 11,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: colors.gold,
              paddingHorizontal: 9,
              paddingVertical: 4,
              overflow: 'hidden',
            }}
          >
            🎁 ÜFF {platformCampaignShort(promo, formatTRY)}
            {promo.code ? ` · ${promo.code}` : ''}
          </Text>
        ) : null}
      </View>
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 14, gap: 3 }}>
        <Text style={{ color: colors.gold, fontSize: 22, fontWeight: '900' }} numberOfLines={1}>
          {r.name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <RatingBadge r={r} light />
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13 }} numberOfLines={1}>
            {[r.cuisines.slice(0, 2).join(' · '), `${times.etaMinutes} dk`].filter(Boolean).join('  •  ')}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function RestaurantCard({
  item,
  rank,
  dim,
  servesHere,
  promos,
  onPress,
}: {
  item: RestaurantSummary;
  rank: number | null;
  dim: boolean;
  servesHere: boolean;
  promos: PlatformCampaignDto[];
  onPress: () => void;
}) {
  const cover = photoUrl(item.imageUrl);
  const times = effectiveTimes(item);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        ui.card,
        shadow(1),
        // flexGrow: yan yana kartlar aynı boyda olsun
        { padding: 0, overflow: 'hidden', borderColor: colors.card, flexGrow: 1 },
        dim && { opacity: 0.6 },
        pressed && { transform: [{ scale: 0.99 }] },
      ]}
    >
      <View>
        {cover ? (
          <Image
            source={{ uri: cover }}
            style={{ width: '100%', aspectRatio: 2.3, backgroundColor: colors.brandSoft }}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={{ width: '100%', aspectRatio: 3.2, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 40, opacity: 0.6 }}>🍽</Text>
          </View>
        )}
        <View style={{ position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {rank && rank <= 3 ? <Ribbon color={colors.warning} label={`🏆 #${rank}`} /> : null}
          {item.topCampaign ? (
            <Ribbon
              color={colors.gold}
              textColor={colors.onGold}
              label={`🏷️ ${
                item.topCampaign.type === 'PERCENT'
                  ? `%${item.topCampaign.value} indirim`
                  : `${formatTRY(item.topCampaign.value)} indirim`
              }${(item.campaignCount ?? 0) > 1 ? ` +${(item.campaignCount ?? 1) - 1}` : ''}`}
            />
          ) : null}
          {item.packageCount ? <Ribbon color={colors.warning} label={`🎁 ${item.packageCount} paket`} /> : null}
        </View>
        <CoverPromoBar campaigns={promos} />
        <View
          style={{
            position: 'absolute',
            right: 12,
            bottom: -14,
            backgroundColor: colors.card,
            borderRadius: 999,
            paddingHorizontal: 10,
            paddingVertical: 5,
            ...shadow(1),
          }}
        >
          <RatingBadge r={item} />
        </View>
      </View>
      <View style={{ padding: 14, paddingTop: 12, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 80 }}>
          <Text style={[ui.h2, { flexShrink: 1 }]} numberOfLines={1}>
            {item.name}
          </Text>
          {!item.isOpen ? (
            <Text style={{ fontSize: 11, fontWeight: '800', color: colors.muted, backgroundColor: colors.bg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' }}>
              KAPALI
            </Text>
          ) : null}
        </View>
        {item.cuisines.length ? (
          <Text style={[ui.muted, { fontSize: 13 }]} numberOfLines={1}>
            {item.cuisines.join(' · ')}
          </Text>
        ) : null}
        {!servesHere ? (
          <Text style={[ui.error, { fontWeight: '700', fontSize: 13 }]}>Mahallene teslimat yapmıyor</Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          <Meta text={`${times.busy ? '🔥 ' : '⏱ '}${times.etaMinutes} dk`} />
          {item.deliveryFee ? (
            <Meta text={`🛵 ${formatTRY(item.deliveryFee)}`} />
          ) : (
            <Meta text="🛵 Ücretsiz" color={colors.success} />
          )}
          <Meta text={`Min. ${formatTRY(item.minOrderAmount)}`} />
        </View>
      </View>
    </Pressable>
  );
}

function Meta({ text, color }: { text: string; color?: string }) {
  return (
    <Text
      style={{
        fontSize: 12,
        fontWeight: '600',
        color: color ?? colors.muted,
        backgroundColor: colors.bg,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 4,
        overflow: 'hidden',
      }}
    >
      {text}
    </Text>
  );
}

function Ribbon({ label, color, textColor = '#fff' }: { label: string; color: string; textColor?: string }) {
  return (
    <Text
      style={{
        backgroundColor: color,
        color: textColor,
        fontWeight: '800',
        fontSize: 12,
        borderRadius: 8,
        paddingHorizontal: 9,
        paddingVertical: 4,
        overflow: 'hidden',
      }}
    >
      {label}
    </Text>
  );
}
