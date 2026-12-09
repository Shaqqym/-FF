import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { formatTRY, type MenuItemDto, type RestaurantSummary } from '@uff/shared';
import { api, photoUrl } from '../api';
import type { Cart } from '../cart';
import { Button, ErrorView, Header, Loading, SecondaryButton } from '../components';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';

export function RestaurantScreen({
  restaurant,
  cart,
  onBack,
  onCheckout,
}: {
  restaurant: RestaurantSummary;
  cart: Cart;
  onBack: () => void;
  onCheckout: () => void;
}) {
  const { data, error, loading, reload } = useAsync(
    () => api.restaurant(restaurant.id),
    [restaurant.id],
  );
  const info = data ?? restaurant;
  const cover = photoUrl(info.imageUrl);
  const cartHere = cart.restaurant?.id === restaurant.id && cart.count > 0;
  const belowMin = cart.subtotal < info.minOrderAmount;
  // Başka restoranın sepeti varken ürün eklenirse önce sor
  const [confirmItem, setConfirmItem] = useState<MenuItemDto | null>(null);
  const otherCart = cart.count > 0 && cart.restaurant && cart.restaurant.id !== restaurant.id;

  const add = (item: MenuItemDto) => {
    if (otherCart) setConfirmItem(item);
    else cart.add(info, item);
  };

  return (
    <View style={ui.screen}>
      <Header title={info.name} onBack={onBack} />
      {loading && !data ? (
        <Loading />
      ) : error && !data ? (
        <ErrorView message={error} onRetry={reload} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 120 }}>
          {cover ? (
            <Image
              source={{ uri: cover }}
              style={{
                width: '100%',
                aspectRatio: 2,
                borderRadius: 14,
                backgroundColor: colors.brandSoft,
              }}
              resizeMode="cover"
              accessibilityIgnoresInvertColors
            />
          ) : null}
          <View style={{ gap: 4 }}>
            {info.description ? <Text style={ui.muted}>{info.description}</Text> : null}
            <Text style={ui.muted}>
              {info.etaMinutes} dk · Teslimat{' '}
              {info.deliveryFee ? formatTRY(info.deliveryFee) : 'ücretsiz'} · Min. sepet{' '}
              {formatTRY(info.minOrderAmount)}
            </Text>
            <Text style={ui.muted}>📍 {info.address}</Text>
            {!info.isOpen ? (
              <Text style={[ui.error, { fontWeight: '700' }]}>
                Restoran şu an kapalı, sipariş alınmıyor.
              </Text>
            ) : null}
          </View>

          {data && data.categories.every((c) => c.items.length === 0) ? (
            <Text style={ui.muted}>Bu restoran menüsünü henüz eklemedi.</Text>
          ) : null}

          {data?.categories.filter((c) => c.items.length > 0).map((cat) => (
            <View key={cat.id} style={{ gap: 8 }}>
              <Text style={ui.h2}>{cat.name}</Text>
              {cat.items.map((item) => (
                <MenuRow
                  key={item.id}
                  item={item}
                  quantity={cart.quantityOf(item.id)}
                  canAdd={info.isOpen && item.available}
                  onAdd={() => add(item)}
                  onRemove={() => cart.remove(item.id)}
                />
              ))}
            </View>
          ))}
        </ScrollView>
      )}

      {cartHere ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 24, gap: 6 }}>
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
            right={<Text style={ui.buttonText}>{formatTRY(cart.subtotal)}</Text>}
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
              label="Yeni sepet başlat"
              onPress={() => {
                if (confirmItem) cart.add(info, confirmItem);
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
        { flexDirection: 'row', alignItems: 'center', gap: 12 },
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
        backgroundColor: disabled ? colors.border : colors.brandSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{ fontSize: 20, fontWeight: '700', color: disabled ? colors.muted : colors.brand }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
