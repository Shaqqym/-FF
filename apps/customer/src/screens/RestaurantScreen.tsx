import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '../Text';
import {
  FREE_DELIVERY_CAMPAIGN_TITLE,
  PACKAGE_SIZE_INFO,
  campaignLabel,
  effectiveTimes,
  formatCountdown,
  formatTRY,
  servesArea,
  todayHoursText,
  type MenuItemDto,
  type ReviewsPage,
  type RestaurantSummary,
  type SurprisePackageDto,
} from '@uff/shared';
import { api, photoUrl } from '../api';
import { useArea } from '../area';
import { packageItem, type Cart } from '../cart';
import {
  Button,
  ErrorView,
  Header,
  LinkButton,
  Loading,
  SecondaryButton,
  Stars,
  useTicker,
} from '../components';
import { formatOrderTime } from '../format';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';
import { chunk, useLayout } from '../layout';
import { usePlatformCampaigns } from '../coupon';
import { CoverPromoBar, RestaurantPromos } from './Promos';
import { WebFooter } from '../WebFooter';

export function RestaurantScreen({
  restaurant,
  cart,
  onBack,
  onCheckout,
  onOpenReferral,
}: {
  restaurant: RestaurantSummary;
  cart: Cart;
  onBack: () => void;
  onCheckout: () => void;
  onOpenReferral?: () => void;
}) {
  // ÜFF kampanyaları ve açık kuponlar (bu restorana uygun olanlar)
  const platform = usePlatformCampaigns(restaurant.id);
  const { data, error, loading, reload } = useAsync(
    () => api.restaurant(restaurant.id),
    [restaurant.id],
  );
  const info = data ?? restaurant;
  const cover = photoUrl(info.imageUrl);
  const cartHere = cart.restaurant?.id === restaurant.id && cart.count > 0;
  const belowMin = cart.subtotal < info.minOrderAmount;
  // Başka restoranın sepeti varken ürün eklenirse önce sor
  const [confirmItem, setConfirmItem] = useState<{ item: MenuItemDto; kind?: 'package' } | null>(
    null,
  );
  const [reviews, setReviews] = useState<ReviewsPage | null>(null);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const times = effectiveTimes(info);
  const { area } = useArea();
  const areas = info.deliveryAreas ?? [];
  const packages = data?.surprisePackages ?? [];
  const now = useTicker(packages.length > 0);
  // Web'de geniş ekranda içerik ortada durur, menü 2 sütun olur
  const { pad, wide, columns } = useLayout();
  const menuColumns = Math.min(columns, 2);

  useEffect(() => {
    api
      .reviews(restaurant.id)
      .then(setReviews)
      .catch(() => undefined);
  }, [restaurant.id]);
  const otherCart = cart.count > 0 && cart.restaurant && cart.restaurant.id !== restaurant.id;

  const add = (item: MenuItemDto) => {
    if (otherCart) setConfirmItem({ item });
    else cart.add(info, item);
  };

  const addPackage = (pkg: SurprisePackageDto) => {
    if (otherCart) setConfirmItem({ item: packageItem(pkg), kind: 'package' });
    else cart.addPackage(info, pkg);
  };

  return (
    <View style={ui.screen}>
      <Header title={info.name} onBack={onBack} />
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <ErrorView message={error} onRetry={reload} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingHorizontal: pad, gap: 16, paddingBottom: 120 }}>
          {cover ? (
            <View style={{ borderRadius: 14, overflow: 'hidden' }}>
              <Image
                source={{ uri: cover }}
                style={{
                  width: '100%',
                  aspectRatio: wide ? 3.6 : columns > 1 ? 2.8 : 2,
                  backgroundColor: colors.brandSoft,
                }}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
              <CoverPromoBar campaigns={platform} />
            </View>
          ) : null}
          <View style={{ gap: 4 }}>
            {info.description ? <Text style={ui.muted}>{info.description}</Text> : null}
            <Text style={ui.muted}>
              {times.busy ? '🔥 Yoğun · ' : ''}
              {times.etaMinutes} dk · Teslimat{' '}
              {info.deliveryFee ? formatTRY(info.deliveryFee) : 'ücretsiz'} · Min. sepet{' '}
              {formatTRY(info.minOrderAmount)}
            </Text>
            <Text style={ui.muted}>📍 Restoran adresi: {info.address}</Text>
            {info.openingHours ? (
              <Text style={ui.muted}>🕒 Bugün: {todayHoursText(info.openingHours)}</Text>
            ) : null}
            {areas.length ? (
              area && !servesArea(areas, area) ? (
                <Text style={[ui.error, { fontWeight: '700' }]}>
                  Bu restoran {area} bölgesine teslimat yapmıyor.
                </Text>
              ) : (
                <Text style={ui.muted}>
                  🛵 Teslimat: {areas.length > 3 ? `${areas.slice(0, 3).join(', ')} ve ${areas.length - 3} bölge daha` : areas.join(', ')}
                </Text>
              )
            ) : null}
            {reviews?.summary.count ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Stars value={reviews.summary.average} />
                <Text style={{ fontWeight: '700' }}>
                  {reviews.summary.average.toLocaleString('tr-TR')}
                </Text>
                <Text style={ui.muted}>({reviews.summary.count} değerlendirme)</Text>
              </View>
            ) : null}
            {!info.isOpen ? (
              <Text style={[ui.error, { fontWeight: '700' }]}>
                Restoran şu an kapalı, sipariş alınmıyor.
              </Text>
            ) : null}
          </View>

          {data?.originalDeliveryFee !== undefined ? (
            <View style={[ui.card, { backgroundColor: colors.success, borderColor: colors.success, gap: 2 }]}>
              <Text style={{ fontWeight: '900', color: '#fff', fontSize: 16 }}>🛵 {FREE_DELIVERY_CAMPAIGN_TITLE}!</Text>
              <Text style={{ color: '#fff' }}>ÜFF kampanyası: bu restorandan siparişte teslimat ücreti yok.</Text>
            </View>
          ) : null}

          <RestaurantPromos campaigns={platform} onOpenReferral={onOpenReferral} />

          {data?.campaigns.map((c) => (
            <View key={c.id} style={[ui.card, { backgroundColor: colors.brand, borderColor: colors.brand, gap: 4 }]}>
              <Text style={{ fontWeight: '900', color: colors.gold, fontSize: 22 }}>
                🏷️ {c.type === 'PERCENT' ? `%${c.value} indirim` : `${formatTRY(c.value)} indirim`}
              </Text>
              <Text style={{ color: '#fff', fontWeight: '700' }}>{c.title}</Text>
              <Text style={{ color: colors.onBrandMuted }}>{campaignLabel(c, formatTRY)} · Sepette seçebilirsin.</Text>
            </View>
          ))}

          {packages.length ? (
            <View style={{ gap: 8 }}>
              <Text style={ui.h2}>🎁 Sürpriz paketler</Text>
              {packages.map((p) => {
                const inCart = cart.quantityOf(p.id);
                const left = formatCountdown(new Date(p.availableUntil).getTime() - now);
                return (
                  <View key={p.id} style={[ui.card, { gap: 6, borderColor: '#f79009', borderWidth: 2 }]}>
                    <Text style={{ fontWeight: '900', color: colors.warningText }}>
                      {PACKAGE_SIZE_INFO[p.size ?? 'MEDIUM'].icon} {PACKAGE_SIZE_INFO[p.size ?? 'MEDIUM'].label} ·{' '}
                      {PACKAGE_SIZE_INFO[p.size ?? 'MEDIUM'].portions}
                    </Text>
                    <Text style={{ fontWeight: '700', fontSize: 16 }}>{p.title}</Text>
                    {p.description ? <Text style={ui.muted}>{p.description}</Text> : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={[ui.muted, { textDecorationLine: 'line-through' }]}>
                        {formatTRY(p.originalPrice)}
                      </Text>
                      <Text style={{ fontWeight: '800', color: colors.brand, fontSize: 16 }}>
                        {formatTRY(p.price)}
                      </Text>
                    </View>
                    <Text style={ui.muted}>
                      Son {p.remaining} adet · {left ? `${left} içinde bitiyor` : 'Süresi doldu'}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      {inCart ? (
                        <>
                          <Stepper label="−" onPress={() => cart.remove(p.id)} />
                          <Text style={{ fontWeight: '700' }}>{inCart}</Text>
                        </>
                      ) : null}
                      <Stepper
                        label="+"
                        onPress={() => addPackage(p)}
                        disabled={!info.isOpen || !left || inCart >= p.remaining}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {data && data.categories.every((c) => c.items.length === 0) ? (
            <Text style={ui.muted}>Bu restoran menüsünü henüz eklemedi.</Text>
          ) : null}

          {data?.categories.filter((c) => c.items.length > 0).map((cat) => (
            <View key={cat.id} style={{ gap: 8 }}>
              <Text style={ui.h2}>{cat.name}</Text>
              {chunk(cat.items, menuColumns).map((row, r) => (
                <View key={r} style={{ flexDirection: 'row', gap: 12 }}>
                  {row.map((item, i) =>
                    item ? (
                      <View key={item.id} style={{ flex: 1 }}>
                        <MenuRow
                          item={item}
                          quantity={cart.quantityOf(item.id)}
                          canAdd={info.isOpen && item.available}
                          onAdd={() => add(item)}
                          onRemove={() => cart.remove(item.id)}
                        />
                      </View>
                    ) : (
                      <View key={`bos-${i}`} style={{ flex: 1 }} />
                    ),
                  )}
                </View>
              ))}
            </View>
          ))}

          {reviews?.reviews.length ? (
            <View style={{ gap: 8 }}>
              <Text style={ui.h2}>Yorumlar</Text>
              {(showAllReviews ? reviews.reviews : reviews.reviews.slice(0, 3)).map((r) => (
                <View key={r.id} style={[ui.card, { gap: 4 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontWeight: '700' }}>{r.customerName}</Text>
                    <Text style={ui.muted}>{formatOrderTime(r.createdAt)}</Text>
                  </View>
                  <Stars value={r.restaurantRating} />
                  {r.comment ? <Text>{r.comment}</Text> : null}
                  {r.reply ? (
                    <View style={{ backgroundColor: colors.brandSoft, borderRadius: 10, padding: 8 }}>
                      <Text style={{ fontWeight: '700' }}>{info.name}</Text>
                      <Text>{r.reply}</Text>
                    </View>
                  ) : null}
                </View>
              ))}
              {reviews.reviews.length > 3 && !showAllReviews ? (
                <LinkButton
                  label={`Tüm yorumlar (${reviews.reviews.length})`}
                  onPress={() => setShowAllReviews(true)}
                />
              ) : null}
            </View>
          ) : null}
          <WebFooter />
        </ScrollView>
      )}

      {cartHere ? (
        <View
          style={[
            { position: 'absolute', left: 16, right: 16, bottom: 24, gap: 6 },
            // Bilgisayarda sağ altta, makul genişlikte
            wide && { left: undefined, right: pad, width: 420 },
          ]}
        >
          {belowMin ? (
            <Text
              style={[
                ui.muted,
                { textAlign: 'center', backgroundColor: colors.card, padding: 6, borderRadius: 8 },
              ]}
            >
              Minimum sepet için {formatTRY(info.minOrderAmount - cart.subtotal)} daha ekle
            </Text>
          ) : null}
          <Button
            label={`Sepete git (${cart.count})`}
            onPress={onCheckout}
            disabled={belowMin || !info.isOpen}
            gold
            right={<Text style={ui.buttonGoldText}>{formatTRY(cart.subtotal)}</Text>}
          />
        </View>
      ) : null}

      <Modal
        visible={!!confirmItem}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmItem(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.4)',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <View style={[ui.card, { gap: 12 }]}>
            <Text style={ui.h2}>Sepetin yenilensin mi?</Text>
            <Text style={ui.muted}>
              Sepetinde {cart.restaurant?.name} ürünleri var. Bir siparişte tek restorandan ürün
              alınabilir. {info.name} için yeni sepet başlatılsın mı?
            </Text>
            <Button
              gold
              label="Yeni sepet başlat"
              onPress={() => {
                if (confirmItem) cart.increment(info, { ...confirmItem, quantity: 1 });
                setConfirmItem(null);
              }}
            />
            <SecondaryButton label="Vazgeç" onPress={() => setConfirmItem(null)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

function MenuRow({
  item,
  quantity,
  canAdd,
  onAdd,
  onRemove,
}: {
  item: MenuItemDto;
  quantity: number;
  canAdd: boolean;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const photo = photoUrl(item.imageUrl);
  return (
    <View
      style={[
        ui.card,
        // flexGrow: 2 sütunlu menüde yan yana kartlar aynı boyda olsun
        { flexDirection: 'row', alignItems: 'center', gap: 12, flexGrow: 1 },
        !item.available && { opacity: 0.5 },
      ]}
    >
      {photo ? (
        <Image
          source={{ uri: photo }}
          style={{ width: 76, height: 76, borderRadius: 10, backgroundColor: colors.brandSoft }}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '600', fontSize: 16 }}>{item.name}</Text>
        {item.description ? <Text style={ui.muted}>{item.description}</Text> : null}
        <Text style={{ fontWeight: '700', color: colors.brand }}>{formatTRY(item.price)}</Text>
        {!item.available ? <Text style={ui.muted}>Tükendi</Text> : null}
      </View>
      {quantity > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Stepper label="−" onPress={onRemove} />
          <Text style={{ fontWeight: '700', minWidth: 16, textAlign: 'center' }}>{quantity}</Text>
          <Stepper label="+" onPress={onAdd} disabled={!canAdd} />
        </View>
      ) : (
        <Stepper label="+" onPress={onAdd} disabled={!canAdd} />
      )}
    </View>
  );
}

function Stepper({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label === '+' ? 'Ekle' : 'Azalt'}
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: disabled ? colors.border : label === '+' ? colors.gold : colors.brandSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontSize: 20,
          fontWeight: '700',
          color: disabled ? colors.muted : label === '+' ? colors.onGold : colors.brand,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
