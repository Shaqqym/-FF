import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ENABLED_PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS_TR,
  formatTRY,
  normalizeTrPhone,
  bestCampaign,
  pointsToKurus,
  usablePoints,
  MIN_POINTS_TO_SPEND,
  servesArea,
  type CampaignDto,
  type OrderDto,
  type PaymentMethod,
} from '@uff/shared';
import { api } from '../api';
import { AreaPicker, useArea } from '../area';
import { maxQuantity, type Cart } from '../cart';
import { Button, Centered, Header, LinkButton } from '../components';
import { awaitingPayment, payOnline, paymentConfig } from '../payment';
import { useSession } from '../session';
import { loadAddresses, loadCustomer, rememberAddress, saveCustomer } from '../storage';
import { colors, ui } from '../theme';
import { AuthForm } from './AuthForm';
import { CheckoutLegalNotice } from '../WebFooter';

export function CheckoutScreen({
  cart,
  onBack,
  onPlaced,
}: {
  cart: Cart;
  onBack: () => void;
  onPlaced: (order: OrderDto) => void;
}) {
  const { customer } = useSession();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [addresses, setAddresses] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>(ENABLED_PAYMENT_METHODS[0]!);
  // Online kart sunucuda açıksa listenin başında gösterilir
  const [onlineCard, setOnlineCard] = useState(false);
  const [sandbox, setSandbox] = useState(false);
  const methods: readonly PaymentMethod[] = onlineCard
    ? ['ONLINE_CARD', ...ENABLED_PAYMENT_METHODS]
    : ENABLED_PAYMENT_METHODS;
  const online = payment === 'ONLINE_CARD';
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [restaurantOpen, setRestaurantOpen] = useState(true);
  const [campaigns, setCampaigns] = useState<CampaignDto[]>([]);
  const [pointsBalance, setPointsBalance] = useState(0);
  const [usePoints, setUsePoints] = useState(false);
  const { area, setArea } = useArea();
  const [pickingArea, setPickingArea] = useState(false);
  const [deliveryAreas, setDeliveryAreas] = useState<string[]>(cart.restaurant?.deliveryAreas ?? []);

  const restaurantId = cart.restaurant?.id;

  // Sepet eski olabilir (uygulama kapanıp açıldı): güncel menü ve fiyatlarla eşitle
  useEffect(() => {
    if (!restaurantId) return;
    const before = cart.lines.map((l) => `${l.item.id}:${l.item.price}`).join(',');
    api
      .restaurant(restaurantId)
      .then((detail) => {
        setRestaurantOpen(detail.isOpen);
        setDeliveryAreas(detail.deliveryAreas ?? []);
        setCampaigns(detail.campaigns);
        const items = new Map(detail.categories.flatMap((c) => c.items).map((i) => [i.id, i]));
        const packages = new Map(detail.surprisePackages.map((p) => [p.id, p]));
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
        cart.sync(detail);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId]);

  useEffect(() => {
    void paymentConfig().then((c) => {
      setOnlineCard(c.onlineCard);
      setSandbox(c.sandbox);
    });
  }, []);

  useEffect(() => {
    if (!customer) return;
    api
      .wallet()
      .then((w) => setPointsBalance(w.balance))
      .catch(() => undefined);
  }, [customer]);

  useEffect(() => {
    void Promise.all([loadCustomer(), loadAddresses()]).then(([saved, list]) => {
      setAddresses(list);
      setAddress((a) => a || list[0] || '');
      setName((n) => n || customer?.name || saved?.name || '');
      setPhone((p) => p || customer?.phone || saved?.phone || '');
    });
  }, [customer]);

  if (!customer) {
    return (
      <View style={ui.screen}>
        <Header title="Sepetim" onBack={onBack} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
          {/* Girişsiz de sepetteki ürünler ve tutar görünsün */}
          {cart.restaurant && cart.count ? (
            <View style={[ui.card, { gap: 6 }]}>
              <Text style={ui.h2}>{cart.restaurant.name}</Text>
              {cart.lines.map((l) => (
                <Row
                  key={l.item.id}
                  label={`${l.quantity} × ${l.item.name}`}
                  value={formatTRY(l.item.price * l.quantity)}
                />
              ))}
              <Row
                label="Teslimat"
                value={cart.deliveryFee ? formatTRY(cart.deliveryFee) : 'Ücretsiz'}
              />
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

  const belowMin = cart.subtotal < restaurant.minOrderAmount;
  // Kampanya yalnızca menü ürünlerine uygulanır (sürpriz paketler zaten indirimli)
  const menuSubtotal = cart.lines
    .filter((l) => l.kind !== 'package')
    .reduce((sum, l) => sum + l.item.price * l.quantity, 0);
  const campaign = bestCampaign(campaigns, menuSubtotal);
  const payable = cart.total - (campaign?.discount ?? 0);
  const points = usePoints ? usablePoints(pointsBalance, payable) : 0;
  const finalTotal = payable - pointsToKurus(points);
  const otherAddresses = addresses.filter((a) => a !== address.trim());
  const areaServed = servesArea(deliveryAreas, area);

  async function submit() {
    setError(null);
    const normalizedPhone = normalizeTrPhone(phone);
    if (name.trim().length < 2) return setError('Ad soyad gerekli');
    if (!normalizedPhone) return setError('Telefon numarası 05XX XXX XX XX biçiminde olmalı');
    if (!area) return setError('Teslimat mahalleni seç');
    if (!areaServed) return setError(`${restaurant!.name} ${area} bölgesine teslimat yapmıyor`);
    if (address.trim().length < 10) return setError('Teslimat adresini biraz daha ayrıntılı yazın');

    setSubmitting(true);
    try {
      const order = await api.createOrder({
        restaurantId: restaurant!.id,
        items: cart.lines
          .filter((l) => l.kind !== 'package')
          .map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
        surprisePackages: cart.lines
          .filter((l) => l.kind === 'package')
          .map((l) => ({ packageId: l.item.id, quantity: l.quantity })),
        usePoints: points > 0,
        paymentMethod: payment,
        customerName: name.trim(),
        customerPhone: normalizedPhone,
        deliveryAddress: address.trim(),
        deliveryArea: area,
        note: note.trim() || undefined,
      });
      await saveCustomer({ name: name.trim(), phone: normalizedPhone, address: address.trim() });
      await rememberAddress(address.trim());
      if (awaitingPayment(order)) {
        // Sipariş oluştu, ödeme sayfası açılır. Ödenmezse takip ekranında
        // tekrar denenebilir ya da iptal edilebilir.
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
    <KeyboardAvoidingView
      style={ui.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Header title="Sepetim" onBack={onBack} />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        {notice ? (
          <Text style={[ui.card, { backgroundColor: colors.brandSoft }]}>{notice}</Text>
        ) : null}

        <View style={[ui.card, { gap: 10 }]}>
          <Text style={ui.h2}>{restaurant.name}</Text>
          <Text style={ui.muted}>📍 {restaurant.address}</Text>
          {cart.lines.map((l) => (
            <View key={l.item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text>{l.item.name}</Text>
                <Text style={ui.muted}>{formatTRY(l.item.price * l.quantity)}</Text>
              </View>
              <Qty label="−" onPress={() => cart.remove(l.item.id)} />
              <Text style={{ fontWeight: '700', minWidth: 18, textAlign: 'center' }}>
                {l.quantity}
              </Text>
              <Qty
                label="+"
                onPress={() => cart.increment(restaurant, l)}
                disabled={l.quantity >= maxQuantity(l)}
              />
            </View>
          ))}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />
          <Row label="Ara toplam" value={formatTRY(cart.subtotal)} />
          <Row
            label="Teslimat"
            value={cart.deliveryFee ? formatTRY(cart.deliveryFee) : 'Ücretsiz'}
          />
          {campaign ? (
            <Row
              label={`🏷️ ${campaign.campaign.title}`}
              value={`−${formatTRY(campaign.discount)}`}
              green
            />
          ) : null}
          {points ? (
            <Row label={`👛 ${points} puan`} value={`−${formatTRY(pointsToKurus(points))}`} green />
          ) : null}
          <Row
            label={online ? 'Kartla ödenecek' : points ? 'Kapıda ödenecek' : 'Toplam'}
            value={formatTRY(finalTotal)}
            bold
          />
          {belowMin ? (
            <Text style={ui.error}>
              Minimum sepet tutarı {formatTRY(restaurant.minOrderAmount)}.{' '}
              {formatTRY(restaurant.minOrderAmount - cart.subtotal)} daha ekle.
            </Text>
          ) : null}
        </View>

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>Teslimat adresi</Text>
          <Pressable
            onPress={() => setPickingArea(true)}
            style={[
              ui.card,
              { paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
              area && !areaServed && { borderColor: colors.danger },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={ui.muted}>Mahalle</Text>
              <Text style={{ fontWeight: '700' }}>{area ?? 'Mahalleni seç'}</Text>
            </View>
            <Text style={{ color: colors.brand, fontWeight: '700' }}>Değiştir</Text>
          </Pressable>
          {area && !areaServed ? (
            <Text style={ui.error}>
              {restaurant.name} bu mahalleye teslimat yapmıyor. Teslimat bölgeleri:{' '}
              {deliveryAreas.join(', ')}
            </Text>
          ) : null}
          <AreaPicker
            visible={pickingArea}
            onClose={() => setPickingArea(false)}
            onPick={setArea}
            selected={area}
          />
          {otherAddresses.length ? (
            <Text style={ui.muted}>Kayıtlı adreslerinden seç ya da aşağıya yeni adres yaz:</Text>
          ) : null}
          {otherAddresses.map((a) => (
            <Pressable
              key={a}
              onPress={() => setAddress(a)}
              style={[ui.card, { paddingVertical: 10 }]}
            >
              <Text numberOfLines={2}>📍 {a}</Text>
            </Pressable>
          ))}
          <TextInput
            style={[ui.input, { minHeight: 72, textAlignVertical: 'top' }]}
            placeholder="Açık adres (mahalle, sokak, bina no, daire, tarif)"
            value={address}
            onChangeText={setAddress}
            multiline
          />
        </View>

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>İletişim</Text>
          <TextInput
            style={ui.input}
            placeholder="Ad soyad"
            value={name}
            onChangeText={setName}
            autoComplete="name"
          />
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

        {pointsBalance > 0 ? (
          <Pressable
            onPress={() => pointsBalance >= MIN_POINTS_TO_SPEND && setUsePoints((v) => !v)}
            style={[
              ui.card,
              { flexDirection: 'row', alignItems: 'center', gap: 10 },
              usePoints && { borderColor: colors.brand },
            ]}
          >
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: 4,
                borderWidth: 2,
                borderColor: usePoints ? colors.brand : colors.muted,
                backgroundColor: usePoints ? colors.brand : 'transparent',
              }}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>Puanlarımı kullan ({pointsBalance} puan)</Text>
              <Text style={ui.muted}>
                {pointsBalance >= MIN_POINTS_TO_SPEND
                  ? `${formatTRY(pointsToKurus(usablePoints(pointsBalance, payable)))} indirim`
                  : `Puan harcamak için en az ${MIN_POINTS_TO_SPEND} puan gerekli`}
              </Text>
            </View>
          </Pressable>
        ) : null}

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>Ödeme</Text>
          {methods.map((m) => (
            <Pressable
              key={m}
              onPress={() => setPayment(m)}
              style={[
                ui.card,
                { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
                payment === m && { borderColor: colors.brand },
              ]}
            >
              <View
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  borderWidth: 2,
                  borderColor: payment === m ? colors.brand : colors.muted,
                  backgroundColor: payment === m ? colors.brand : 'transparent',
                }}
              />
              <View style={{ flex: 1 }}>
                <Text>{PAYMENT_METHOD_LABELS_TR[m]}</Text>
                {m === 'ONLINE_CARD' ? (
                  <Text style={ui.muted}>Güvenli ödeme sayfası (iyzico), 3D Secure</Text>
                ) : null}
              </View>
            </Pressable>
          ))}
          {online ? (
            <Text style={ui.muted}>
              Kart bilgilerin ÜFF'ye gelmez; iyzico'nun güvenli sayfasında ödersin. Sipariş ödeme
              alınınca restorana iletilir. Restoran iptal ederse ücret kartına iade edilir.
              {sandbox ? ' (TEST ortamı: gerçek para çekilmez.)' : ''}
            </Text>
          ) : null}
        </View>

        {!restaurantOpen ? (
          <Text style={[ui.error, { fontWeight: '700' }]}>
            Restoran şu an kapalı, sipariş alınmıyor.
          </Text>
        ) : null}
        {error ? <Text style={ui.error}>{error}</Text> : null}
        <CheckoutLegalNotice />
        <Button
          label={online ? `Kartla öde · ${formatTRY(finalTotal)}` : `Siparişi ver · ${formatTRY(finalTotal)}`}
          onPress={() => void submit()}
          loading={submitting}
          disabled={belowMin || !restaurantOpen || (!!area && !areaServed)}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Qty({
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

function Row({
  label,
  value,
  bold,
  green,
}: {
  label: string;
  value: string;
  bold?: boolean;
  green?: boolean;
}) {
  const style = bold
    ? { fontWeight: '700' as const, fontSize: 16 }
    : green
      ? { color: colors.success, fontWeight: '600' as const }
      : ui.muted;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={style}>{label}</Text>
      <Text style={style}>{value}</Text>
    </View>
  );
}
