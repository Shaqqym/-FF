import { useEffect, useMemo, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../Text';
import {
  ENABLED_PAYMENT_METHODS,
  FREE_DELIVERY_CAMPAIGN_TITLE,
  PAYMENT_METHOD_LABELS_TR,
  POINTS_NAME,
  campaignDiscount,
  campaignLabel,
  formatTRY,
  isCampaignLive,
  normalizeTrPhone,
  bestCampaign,
  bestPlatformCampaign,
  platformCampaignLabel,
  platformCashbackPoints,
  platformDiscount,
  pointsToKurus,
  usablePoints,
  MIN_POINTS_TO_SPEND,
  servesArea,
  type AddressDto,
  type CampaignDto,
  type MenuItemDto,
  type OrderDto,
  type PlatformCampaignDto,
  type PaymentMethod,
  type RestaurantDetail,
} from '@uff/shared';
import { api, photoUrl } from '../api';
import { useArea } from '../area';
import { maxQuantity, type Cart } from '../cart';
import { Button, Centered, Header, LinkButton } from '../components';
import { awaitingPayment, payOnline, paymentConfig } from '../payment';
import { useSession } from '../session';
import { loadCustomer, saveCustomer } from '../storage';
import { colors, ui } from '../theme';
import { AuthForm } from './AuthForm';
import { AddressForm, useAddresses } from './Addresses';
import { CheckoutLegalNotice, PaymentBadges } from '../WebFooter';
import { takePendingCoupon } from '../coupon';

/** Sepette yapılan seçimler; ödeme adımına taşınır */
export interface CheckoutDraft {
  /** null: kampanya kullanma */
  campaignId: string | null;
  /** Seçilen ÜFF kampanyası (kuponla gelen dahil); null: kullanma */
  platformCampaign: PlatformCampaignDto | null;
  /** Kuponla geldiyse yazılan kod */
  couponCode?: string;
  usePoints: boolean;
  address: AddressDto;
}

/** Menü ürünlerinin ara toplamı (kampanya yalnızca bunlara uygulanır) */
const menuSubtotalOf = (cart: Cart) =>
  cart.lines.filter((l) => l.kind !== 'package').reduce((sum, l) => sum + l.item.price * l.quantity, 0);

/** Sepetin tutarları: kampanya, ÜFFpara ve ücretsiz teslimat dahil */
export function cartTotals(
  cart: Cart,
  detail: RestaurantDetail | null,
  campaignId: string | null | undefined,
  usePoints: boolean,
  pointsBalance: number,
  /** Silinmiş hesabın bilgileriyle açılan hesap: kampanya ve ücretsiz teslimat yok */
  noCampaigns = false,
  /** Seçilen ÜFF kampanyası (ÜFF karşılar; restoran kampanyasından sonra uygulanır) */
  platformCampaign: PlatformCampaignDto | null = null,
) {
  const shownFee = detail?.deliveryFee ?? cart.restaurant?.deliveryFee ?? 0;
  const waived = noCampaigns ? 0 : (detail?.originalDeliveryFee ?? 0);
  const deliveryFee = noCampaigns ? (detail?.originalDeliveryFee ?? shownFee) : shownFee;
  const menuSubtotal = menuSubtotalOf(cart);
  const campaigns = noCampaigns ? [] : (detail?.campaigns ?? []);
  const chosen = campaignId ? campaigns.find((c) => c.id === campaignId) : null;
  const campaign =
    campaignId === undefined
      ? bestCampaign(campaigns, menuSubtotal)
      : chosen && isCampaignLive(chosen)
        ? { campaign: chosen, discount: campaignDiscount(chosen, menuSubtotal) }
        : null;
  const discount = campaign?.discount ?? 0;
  // ÜFF kampanyası restoran indirimi düşülmüş sepet tutarı üzerinden
  const platformBase = cart.subtotal - discount;
  const platform = noCampaigns ? null : platformCampaign;
  const pDiscount = platform ? platformDiscount(platform, platformBase) : 0;
  const pCashback = platform ? platformCashbackPoints(platform, platformBase) : 0;
  const payable = cart.subtotal + deliveryFee - discount - pDiscount;
  const points = usePoints ? usablePoints(pointsBalance, payable) : 0;
  return {
    deliveryFee,
    waived,
    menuSubtotal,
    campaign: campaign && campaign.discount > 0 ? campaign : null,
    platformBase,
    platform: platform && (pDiscount > 0 || pCashback > 0) ? { campaign: platform, discount: pDiscount, cashback: pCashback } : null,
    payable,
    points,
    total: payable - pointsToKurus(points),
  };
}

/**
 * Sepet: ürünler, aynı restorandan başka ürün ekleme, kampanya ve ÜFFpara
 * seçimi, teslimat adresi kontrolü. Sonra ödeme adımına geçilir.
 */
export function CartScreen({
  cart,
  onBack,
  onContinue,
}: {
  cart: Cart;
  onBack: () => void;
  onContinue: (draft: CheckoutDraft) => void;
}) {
  const { customer } = useSession();
  const noCampaigns = !!customer?.campaignsBlocked;
  const { setArea } = useArea();
  const [detail, setDetail] = useState<RestaurantDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // undefined: henüz seçilmedi (en iyisi önerilir)
  const [campaignId, setCampaignId] = useState<string | null | undefined>(undefined);
  const [pointsBalance, setPointsBalance] = useState(0);
  const [usePoints, setUsePoints] = useState(false);
  const addresses = useAddresses();
  const [addressId, setAddressId] = useState<string | null>(null);
  const [addingAddress, setAddingAddress] = useState(false);
  // ÜFF kampanyaları: liste, seçim (undefined: en faydalısı) ve kupon
  const [platformList, setPlatformList] = useState<PlatformCampaignDto[]>([]);
  const [platformId, setPlatformId] = useState<string | null | undefined>(undefined);
  const [coupon, setCoupon] = useState<{ code: string; campaign: PlatformCampaignDto } | null>(null);
  const [couponText, setCouponText] = useState('');
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);

  const restaurantId = cart.restaurant?.id;

  useEffect(() => {
    if (!restaurantId || !customer || noCampaigns) return;
    api
      .platformCampaigns(restaurantId)
      .then(setPlatformList)
      .catch(() => undefined);
    // Restoran sayfasında "Kuponu kullan"a dokunduysa kupon kendiliğinden uygulanır
    const pending = takePendingCoupon();
    if (pending) void applyCoupon(pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId, customer, noCampaigns]);

  // Sepet eski olabilir (uygulama kapanıp açıldı): güncel menü ve fiyatlarla eşitle
  useEffect(() => {
    if (!restaurantId) return;
    const before = cart.lines.map((l) => `${l.item.id}:${l.item.price}`).join(',');
    api
      .restaurant(restaurantId)
      .then((d) => {
        setDetail(d);
        const items = new Map(d.categories.flatMap((c) => c.items).map((i) => [i.id, i]));
        const packages = new Map(d.surprisePackages.map((p) => [p.id, p]));
        const price = (l: (typeof cart.lines)[number]) =>
          l.kind === 'package'
            ? packages.get(l.item.id)?.price
            : items.get(l.item.id)?.available
              ? items.get(l.item.id)!.price
              : undefined;
        const after = cart.lines
          .filter((l) => price(l) !== undefined)
          .map((l) => `${l.item.id}:${price(l)}`)
          .join(',');
        if (after !== before) setNotice('Sepetin restoranın güncel menüsüne göre güncellendi.');
        cart.sync(d);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId]);

  useEffect(() => {
    if (!customer) return;
    api
      .wallet()
      .then((w) => setPointsBalance(w.balance))
      .catch(() => undefined);
  }, [customer]);

  // İlk adres: restoranın teslim ettiği en son kullanılan adres
  const areas = detail?.deliveryAreas ?? cart.restaurant?.deliveryAreas ?? [];
  useEffect(() => {
    if (addressId || !addresses.list?.length) return;
    const served = addresses.list.find((a) => servesArea(areas, a.area));
    setAddressId((served ?? addresses.list[0])!.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addresses.list, detail]);

  const upsell = useMemo(() => {
    if (!detail) return [] as MenuItemDto[];
    const inCart = new Set(cart.lines.map((l) => l.item.id));
    return detail.categories
      .flatMap((c) => c.items)
      .filter((i) => i.available && !inCart.has(i.id))
      .slice(0, 12);
  }, [detail, cart.lines]);

  if (!customer) {
    return (
      <View style={ui.screen}>
        <Header title="Sepetim" onBack={onBack} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
          {cart.restaurant && cart.count ? (
            <View style={[ui.card, { gap: 6 }]}>
              <Text style={ui.h2}>{cart.restaurant.name}</Text>
              {cart.lines.map((l) => (
                <Row key={l.item.id} label={`${l.quantity} × ${l.item.name}`} value={formatTRY(l.item.price * l.quantity)} />
              ))}
              <Row label="Toplam" value={formatTRY(cart.subtotal + cart.deliveryFee)} bold />
            </View>
          ) : null}
          <AuthForm intro="Siparişini verebilmek ve takip edebilmek için giriş yap ya da hızlıca hesap oluştur. Sepetin korunur." />
        </ScrollView>
      </View>
    );
  }

  const restaurant = cart.restaurant;
  if (!restaurant || cart.count === 0) {
    return (
      <View style={ui.screen}>
        <Header title="Sepetim" onBack={onBack} />
        <Centered>
          <Text style={ui.muted}>{notice ?? 'Sepetin boş.'}</Text>
          <LinkButton label="Restoranlara dön" onPress={onBack} />
        </Centered>
      </View>
    );
  }

  const info = detail ?? restaurant;
  const isOpen = detail?.isOpen ?? restaurant.isOpen;
  // ÜFF kampanyası: kupon > seçilen > en faydalısı (restoran indirimi düşülmüş tutara göre)
  const base = cartTotals(cart, detail, campaignId, false, 0, noCampaigns).platformBase;
  const platformChosen = coupon
    ? coupon.campaign
    : platformId === undefined
      ? (bestPlatformCampaign(platformList, base)?.campaign ?? null)
      : (platformList.find((c) => c.id === platformId) ?? null);
  const t = cartTotals(cart, detail, campaignId, usePoints, pointsBalance, noCampaigns, platformChosen);
  const belowMin = cart.subtotal < info.minOrderAmount;
  const address = addresses.list?.find((a) => a.id === addressId) ?? null;
  const areaServed = !!address && servesArea(areas, address.area);
  const campaigns = noCampaigns ? [] : (detail?.campaigns ?? []).filter((c) => isCampaignLive(c));
  const selectedCampaignId = noCampaigns
    ? null
    : campaignId === undefined
      ? (t.campaign?.campaign.id ?? null)
      : campaignId;

  function next() {
    setError(null);
    if (!address) return setError('Teslimat adresini seç ya da yeni adres ekle');
    if (!areaServed) return setError(`${restaurant!.name} ${address.area} bölgesine teslimat yapmıyor`);
    setArea(address.area);
    onContinue({
      campaignId: selectedCampaignId,
      platformCampaign: t.platform?.campaign ?? null,
      couponCode: coupon && t.platform ? coupon.code : undefined,
      usePoints: t.points > 0,
      address,
    });
  }

  async function applyCoupon(given?: string) {
    const code = (given ?? couponText).trim();
    if (!code || !restaurantId) return;
    setCouponError(null);
    setCouponBusy(true);
    try {
      const c = await api.checkCoupon(code, restaurantId);
      setCoupon({ code, campaign: c });
      if (!given) setCouponText('');
    } catch (e) {
      setCouponError((e as Error).message);
    } finally {
      setCouponBusy(false);
    }
  }

  return (
    <View style={ui.screen}>
      <Header title="Sepetim" onBack={onBack} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {notice ? <Text style={[ui.card, { backgroundColor: colors.brandSoft }]}>{notice}</Text> : null}

        <View style={[ui.card, { gap: 10 }]}>
          <Text style={ui.h2}>{restaurant.name}</Text>
          {cart.lines.map((l) => (
            <View key={l.item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text>{l.item.name}</Text>
                <Text style={ui.muted}>{formatTRY(l.item.price * l.quantity)}</Text>
              </View>
              <Qty label="−" onPress={() => cart.remove(l.item.id)} />
              <Text style={{ fontWeight: '700', minWidth: 18, textAlign: 'center' }}>{l.quantity}</Text>
              <Qty label="+" onPress={() => cart.increment(restaurant, l)} disabled={l.quantity >= maxQuantity(l)} />
            </View>
          ))}
          {belowMin ? (
            <Text style={ui.error}>
              Minimum sepet tutarı {formatTRY(info.minOrderAmount)}. {formatTRY(info.minOrderAmount - cart.subtotal)} daha ekle.
            </Text>
          ) : null}
        </View>

        {upsell.length ? (
          <View style={{ gap: 8 }}>
            <Text style={ui.h2}>{restaurant.name} menüsünden ekle</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {upsell.map((item) => {
                const photo = photoUrl(item.imageUrl);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => cart.add(restaurant, item)}
                    disabled={!isOpen}
                    style={[ui.card, { width: 140, padding: 10, gap: 4 }]}
                  >
                    {photo ? (
                      <Image source={{ uri: photo }} style={{ width: '100%', height: 70, borderRadius: 8 }} resizeMode="cover" />
                    ) : null}
                    <Text numberOfLines={2} style={{ fontWeight: '600' }}>
                      {item.name}
                    </Text>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontWeight: '700', color: colors.brand }}>{formatTRY(item.price)}</Text>
                      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.brand }}>＋</Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>🏷️ Kampanyalar ve indirimler</Text>
          {noCampaigns ? (
            <Text style={[ui.card, ui.muted]}>
              Bu hesap daha önce silinmiş bir hesabın telefonu ya da e-postasıyla açıldığı için kampanyalar ve
              ücretsiz teslimat uygulanmıyor.
            </Text>
          ) : null}
          {!noCampaigns &&
          (t.waived > 0 || (detail && detail.deliveryFee === 0 && detail.originalDeliveryFee !== undefined)) ? (
            <View style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 10, borderColor: colors.success }]}>
              <Text style={{ fontSize: 22 }}>🛵</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: colors.success }}>{FREE_DELIVERY_CAMPAIGN_TITLE}</Text>
                <Text style={ui.muted}>ÜFF kampanyası, sepetine otomatik uygulandı.</Text>
              </View>
              <Text style={{ fontWeight: '800', color: colors.success }}>✓</Text>
            </View>
          ) : null}
          {campaigns.map((c) => (
            <CampaignOption
              key={c.id}
              campaign={c}
              menuSubtotal={t.menuSubtotal}
              selected={selectedCampaignId === c.id}
              onPress={() => setCampaignId(selectedCampaignId === c.id ? null : c.id)}
            />
          ))}
          {!campaigns.length && !noCampaigns && !platformList.length && !coupon ? (
            <Text style={ui.muted}>Bu restoranın şu an kampanyası yok.</Text>
          ) : null}
          {!noCampaigns && (platformList.length || coupon) ? (
            <Text style={[ui.muted, { fontWeight: '700', marginTop: 4 }]}>ÜFF'ten (restoran kampanyasıyla birlikte geçerli)</Text>
          ) : null}
          {coupon ? (
            <PlatformOption
              campaign={coupon.campaign}
              base={t.platformBase}
              selected={!!t.platform}
              badge={`Kupon: ${coupon.code.toLocaleUpperCase('tr-TR')}`}
              onPress={() => setCoupon(null)}
              actionLabel="Kaldır"
            />
          ) : (
            platformList.map((c) => (
              <PlatformOption
                key={c.id}
                campaign={c}
                base={t.platformBase}
                selected={platformChosen?.id === c.id && !!t.platform}
                badge={c.code ? `Kupon: ${c.code} · dokun, uygulansın` : undefined}
                onPress={() =>
                  c.code ? void applyCoupon(c.code) : setPlatformId(platformChosen?.id === c.id ? null : c.id)
                }
              />
            ))
          )}
          {!noCampaigns ? (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput
                  style={[ui.input, { flex: 1 }]}
                  placeholder="Kupon kodun var mı?"
                  value={couponText}
                  onChangeText={(v) => {
                    setCouponText(v);
                    setCouponError(null);
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={20}
                  onSubmitEditing={() => void applyCoupon()}
                />
                <Button label="Uygula" onPress={() => void applyCoupon()} loading={couponBusy} disabled={!couponText.trim()} />
              </View>
              {couponError ? <Text style={ui.error}>{couponError}</Text> : null}
            </View>
          ) : null}
          {pointsBalance > 0 ? (
            <Pressable
              onPress={() => pointsBalance >= MIN_POINTS_TO_SPEND && setUsePoints((v) => !v)}
              style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 10 }, usePoints && { borderColor: colors.brand }]}
            >
              <Check checked={usePoints} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700' }}>
                  👛 {POINTS_NAME} kullan ({pointsBalance} {POINTS_NAME})
                </Text>
                <Text style={ui.muted}>
                  {pointsBalance >= MIN_POINTS_TO_SPEND
                    ? `${formatTRY(pointsToKurus(usablePoints(pointsBalance, t.payable)))} indirim`
                    : `Kullanmak için en az ${MIN_POINTS_TO_SPEND} ${POINTS_NAME} gerekli`}
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>📍 Teslimat adresi</Text>
          {addresses.list === null ? <Text style={ui.muted}>Adreslerin yükleniyor…</Text> : null}
          {addresses.list?.map((a) => {
            const served = servesArea(areas, a.area);
            const active = a.id === addressId;
            return (
              <Pressable
                key={a.id}
                onPress={() => setAddressId(a.id)}
                style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }, active && { borderColor: served ? colors.brand : colors.danger }]}
              >
                <Radio checked={active} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700' }}>{a.label}</Text>
                  <Text style={ui.muted} numberOfLines={2}>
                    {a.area}, {a.address}
                  </Text>
                  {!served ? <Text style={[ui.error, { fontWeight: '600' }]}>Bu restoran bu mahalleye teslimat yapmıyor</Text> : null}
                </View>
              </Pressable>
            );
          })}
          <LinkButton label="＋ Yeni adres ekle" onPress={() => setAddingAddress(true)} />
          <AddressForm
            visible={addingAddress}
            onClose={() => setAddingAddress(false)}
            onSaved={(a) => {
              void addresses.reload();
              setAddressId(a.id);
            }}
          />
          {address && !areaServed && areas.length ? (
            <Text style={ui.muted}>Teslimat bölgeleri: {areas.join(', ')}</Text>
          ) : null}
        </View>

        <View style={[ui.card, { gap: 6 }]}>
          <Row label="Ara toplam" value={formatTRY(cart.subtotal)} />
          {t.waived ? (
            <Row label={`🛵 Teslimat (${FREE_DELIVERY_CAMPAIGN_TITLE.toLocaleLowerCase('tr-TR')})`} value={`${formatTRY(t.waived)} → ${formatTRY(0)}`} green />
          ) : (
            <Row label="Teslimat" value={t.deliveryFee ? formatTRY(t.deliveryFee) : 'Ücretsiz'} />
          )}
          {t.campaign ? <Row label={`🏷️ ${t.campaign.campaign.title}`} value={`−${formatTRY(t.campaign.discount)}`} green /> : null}
          <PlatformRows t={t} />
          {t.points ? <Row label={`👛 ${t.points} ${POINTS_NAME}`} value={`−${formatTRY(pointsToKurus(t.points))}`} green /> : null}
          <Row label="Toplam" value={formatTRY(t.total)} bold />
        </View>

        {!isOpen ? <Text style={[ui.error, { fontWeight: '700' }]}>Restoran şu an kapalı, sipariş alınmıyor.</Text> : null}
        {error ? <Text style={ui.error}>{error}</Text> : null}
        <Button
          gold
          label={`Ödemeye geç · ${formatTRY(t.total)}`}
          onPress={next}
          disabled={belowMin || !isOpen || !detail}
        />
      </ScrollView>
    </View>
  );
}

function CampaignOption({
  campaign,
  menuSubtotal,
  selected,
  onPress,
}: {
  campaign: CampaignDto;
  menuSubtotal: number;
  selected: boolean;
  onPress: () => void;
}) {
  const discount = campaignDiscount(campaign, menuSubtotal);
  const missing = campaign.minOrderAmount - menuSubtotal;
  return (
    <Pressable
      onPress={onPress}
      disabled={!discount}
      style={[
        ui.card,
        { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brandSoft },
        selected && { borderColor: colors.brand, borderWidth: 2 },
        !discount && { opacity: 0.7 },
      ]}
    >
      <Radio checked={selected} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', color: colors.brand }}>{campaign.title}</Text>
        <Text>{campaignLabel(campaign, formatTRY)}</Text>
        {!discount && missing > 0 ? (
          <Text style={ui.muted}>Kullanmak için {formatTRY(missing)} daha ekle</Text>
        ) : null}
      </View>
      {discount ? <Text style={{ fontWeight: '800', color: colors.success }}>−{formatTRY(discount)}</Text> : null}
    </Pressable>
  );
}

/** ÜFF kampanyası satırı: indirim ya da teslimde kazanılacak ÜFFpara */
function PlatformRows({ t }: { t: ReturnType<typeof cartTotals> }) {
  if (!t.platform) return null;
  return t.platform.discount ? (
    <Row label={`🎁 ${t.platform.campaign.title}`} value={`−${formatTRY(t.platform.discount)}`} green />
  ) : (
    <Row label={`🎁 ${t.platform.campaign.title} (teslimde)`} value={`+${t.platform.cashback} ${POINTS_NAME}`} green />
  );
}

function PlatformOption({
  campaign,
  base,
  selected,
  onPress,
  badge,
  actionLabel,
}: {
  campaign: PlatformCampaignDto;
  base: number;
  selected: boolean;
  onPress: () => void;
  badge?: string;
  actionLabel?: string;
}) {
  const discount = platformDiscount(campaign, base);
  const cashback = platformCashbackPoints(campaign, base);
  const usable = discount > 0 || cashback > 0;
  const missing = campaign.minOrderAmount - base;
  return (
    <Pressable
      onPress={onPress}
      disabled={!usable && !actionLabel}
      style={[
        ui.card,
        { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brandSoft },
        selected && { borderColor: colors.brand, borderWidth: 2 },
        !usable && { opacity: 0.7 },
      ]}
    >
      {actionLabel ? null : <Radio checked={selected} />}
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', color: colors.brand }}>🎁 {campaign.title}</Text>
        <Text>{platformCampaignLabel(campaign, formatTRY)}</Text>
        {badge ? <Text style={ui.muted}>{badge}</Text> : null}
        {campaign.description ? <Text style={ui.muted}>{campaign.description}</Text> : null}
        {!usable && missing > 0 ? <Text style={ui.muted}>Kullanmak için {formatTRY(missing)} daha ekle</Text> : null}
      </View>
      {usable ? (
        <Text style={{ fontWeight: '800', color: colors.success }}>
          {discount ? `−${formatTRY(discount)}` : `+${cashback} ${POINTS_NAME}`}
        </Text>
      ) : null}
      {actionLabel ? <Text style={{ fontWeight: '700', color: colors.brand }}>{actionLabel}</Text> : null}
    </Pressable>
  );
}

/**
 * Ödeme adımı: iletişim, not ve ödeme yöntemi. Sepette seçilen kampanya,
 * ÜFFpara ve adresle siparişi verir.
 */
export function PaymentScreen({
  cart,
  draft,
  onBack,
  onPlaced,
}: {
  cart: Cart;
  draft: CheckoutDraft;
  onBack: () => void;
  onPlaced: (order: OrderDto) => void;
}) {
  const { customer } = useSession();
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>(ENABLED_PAYMENT_METHODS[0]!);
  const [onlineCard, setOnlineCard] = useState(false);
  const [sandbox, setSandbox] = useState(false);
  const [detail, setDetail] = useState<RestaurantDetail | null>(null);
  const [pointsBalance, setPointsBalance] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const methods: readonly PaymentMethod[] = onlineCard ? ['ONLINE_CARD', ...ENABLED_PAYMENT_METHODS] : ENABLED_PAYMENT_METHODS;
  const online = payment === 'ONLINE_CARD';

  useEffect(() => {
    void paymentConfig().then((c) => {
      setOnlineCard(c.onlineCard);
      setSandbox(c.sandbox);
    });
    void loadCustomer().then((saved) => {
      setName((n) => n || saved?.name || '');
      setPhone((p) => p || saved?.phone || '');
    });
    if (cart.restaurant) api.restaurant(cart.restaurant.id).then(setDetail, () => undefined);
    if (draft.usePoints) api.wallet().then((w) => setPointsBalance(w.balance), () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restaurant = cart.restaurant;
  if (!restaurant || !cart.count) {
    return (
      <View style={ui.screen}>
        <Header title="Ödeme" onBack={onBack} />
        <Centered>
          <Text style={ui.muted}>Sepetin boş.</Text>
        </Centered>
      </View>
    );
  }
  const t = cartTotals(
    cart,
    detail,
    draft.campaignId,
    draft.usePoints,
    pointsBalance,
    !!customer?.campaignsBlocked,
    draft.platformCampaign,
  );

  async function submit() {
    setError(null);
    const normalizedPhone = normalizeTrPhone(phone);
    if (name.trim().length < 2) return setError('Ad soyad gerekli');
    if (!normalizedPhone) return setError('Telefon numarası 05XX XXX XX XX biçiminde olmalı');
    setSubmitting(true);
    try {
      const order = await api.createOrder({
        restaurantId: restaurant!.id,
        items: cart.lines.filter((l) => l.kind !== 'package').map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
        surprisePackages: cart.lines
          .filter((l) => l.kind === 'package')
          .map((l) => ({ packageId: l.item.id, quantity: l.quantity })),
        usePoints: draft.usePoints,
        campaignId: draft.campaignId,
        ...(draft.couponCode
          ? { couponCode: draft.couponCode }
          : { platformCampaignId: t.platform?.campaign.id ?? null }),
        paymentMethod: payment,
        customerName: name.trim(),
        customerPhone: normalizedPhone,
        deliveryAddress: `${draft.address.address}${draft.address.label ? ` (${draft.address.label})` : ''}`,
        deliveryArea: draft.address.area,
        note: note.trim() || undefined,
      });
      await saveCustomer({ name: name.trim(), phone: normalizedPhone, address: draft.address.address });
      // Kullanılan adres listede en üste çıksın
      void api.updateAddress(draft.address.id, {
        label: draft.address.label,
        area: draft.address.area,
        address: draft.address.address,
      }).catch(() => undefined);
      if (awaitingPayment(order)) {
        const paid = await payOnline(order.id).catch(() => order);
        onPlaced(paid);
        return;
      }
      onPlaced(order);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title="Ödeme" onBack={onBack} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={[ui.card, { gap: 6 }]}>
          <Text style={ui.h2}>{restaurant.name}</Text>
          <Text style={ui.muted}>
            {cart.count} ürün · 📍 {draft.address.label}: {draft.address.area}, {draft.address.address}
          </Text>
          {t.waived ? <Row label={`🛵 ${FREE_DELIVERY_CAMPAIGN_TITLE}`} value={`−${formatTRY(t.waived)}`} green /> : null}
          {t.campaign ? <Row label={`🏷️ ${t.campaign.campaign.title}`} value={`−${formatTRY(t.campaign.discount)}`} green /> : null}
          <PlatformRows t={t} />
          {t.points ? <Row label={`👛 ${t.points} ${POINTS_NAME}`} value={`−${formatTRY(pointsToKurus(t.points))}`} green /> : null}
          <Row label={online ? 'Kartla ödenecek' : 'Kapıda ödenecek'} value={formatTRY(t.total)} bold />
          <LinkButton label="Sepeti düzenle" onPress={onBack} />
        </View>

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>İletişim</Text>
          <TextInput style={ui.input} placeholder="Ad soyad" value={name} onChangeText={setName} autoComplete="name" />
          <TextInput
            style={ui.input}
            placeholder="Telefon (05XX XXX XX XX)"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
          />
          <TextInput
            style={ui.input}
            placeholder="Restorana not (isteğe bağlı, ör. zil çalışmıyor)"
            value={note}
            onChangeText={setNote}
            maxLength={300}
          />
        </View>

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>Ödeme yöntemi</Text>
          {methods.map((m) => (
            <Pressable
              key={m}
              onPress={() => setPayment(m)}
              style={[ui.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }, payment === m && { borderColor: colors.brand }]}
            >
              <Radio checked={payment === m} />
              <View style={{ flex: 1 }}>
                <Text>{PAYMENT_METHOD_LABELS_TR[m]}</Text>
                {m === 'ONLINE_CARD' ? <Text style={ui.muted}>Güvenli ödeme sayfası (iyzico), 3D Secure</Text> : null}
              </View>
            </Pressable>
          ))}
          {online ? (
            <Text style={ui.muted}>
              Kart bilgilerin ÜFF'ye gelmez; iyzico'nun güvenli sayfasında ödersin. Sipariş ödeme alınınca restorana
              iletilir. İptal olursa iadeyi kartına ya da ÜFF Cüzdan'a almayı seçebilirsin.
              {sandbox ? ' (TEST ortamı: gerçek para çekilmez.)' : ''}
            </Text>
          ) : null}
          <Text style={ui.muted}>Siparişini verdikten sonraki ilk 3 dakika içinde uygulamadan iptal edebilirsin.</Text>
        </View>

        {error ? <Text style={ui.error}>{error}</Text> : null}
        <PaymentBadges />
        <CheckoutLegalNotice />
        <Button
          gold
          label={online ? `Kartla öde · ${formatTRY(t.total)}` : `Siparişi ver · ${formatTRY(t.total)}`}
          onPress={() => void submit()}
          loading={submitting}
          disabled={!detail}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Radio({ checked }: { checked: boolean }) {
  return (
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
  );
}

function Check({ checked }: { checked: boolean }) {
  return (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 4,
        borderWidth: 2,
        borderColor: checked ? colors.brand : colors.muted,
        backgroundColor: checked ? colors.brand : 'transparent',
      }}
    />
  );
}

function Qty({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label === '+' ? 'Bir tane daha' : 'Bir tane azalt'}
      style={{
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: disabled ? colors.border : colors.brandSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: 18, fontWeight: '700', color: colors.brand }}>{label}</Text>
    </Pressable>
  );
}

function Row({ label, value, bold, green }: { label: string; value: string; bold?: boolean; green?: boolean }) {
  const style = bold
    ? { fontWeight: '700' as const, fontSize: 16 }
    : green
      ? { color: colors.success, fontWeight: '600' as const }
      : ui.muted;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
      <Text style={[style, { flex: 1 }]}>{label}</Text>
      <Text style={style}>{value}</Text>
    </View>
  );
}
