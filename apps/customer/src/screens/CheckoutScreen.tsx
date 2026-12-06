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
  type OrderDto,
  type PaymentMethod,
} from '@uff/shared';
import { api } from '../api';
import type { Cart } from '../cart';
import { Button, Header } from '../components';
import { loadCustomer, saveCustomer } from '../storage';
import { colors, ui } from '../theme';

export function CheckoutScreen({
  cart,
  onBack,
  onPlaced,
}: {
  cart: Cart;
  onBack: () => void;
  onPlaced: (order: OrderDto) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>(ENABLED_PAYMENT_METHODS[0]!);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void loadCustomer().then((c) => {
      if (!c) return;
      setName(c.name);
      setPhone(c.phone);
      setAddress(c.address);
    });
  }, []);

  const restaurant = cart.restaurant;
  if (!restaurant) return null;

  async function submit() {
    setError(null);
    const normalizedPhone = normalizeTrPhone(phone);
    if (name.trim().length < 2) return setError('Ad soyad gerekli');
    if (!normalizedPhone) return setError('Telefon numarası 05XX XXX XX XX biçiminde olmalı');
    if (address.trim().length < 10) return setError('Teslimat adresini biraz daha ayrıntılı yazın');

    setSubmitting(true);
    try {
      const order = await api.createOrder({
        restaurantId: restaurant!.id,
        items: cart.lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
        paymentMethod: payment,
        customerName: name.trim(),
        customerPhone: normalizedPhone,
        deliveryAddress: address.trim(),
        note: note.trim() || undefined,
      });
      await saveCustomer({ name: name.trim(), phone: normalizedPhone, address: address.trim() });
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
        <View style={[ui.card, { gap: 8 }]}>
          <Text style={ui.h2}>{restaurant.name}</Text>
          {cart.lines.map((l) => (
            <View key={l.item.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text>
                {l.quantity} × {l.item.name}
              </Text>
              <Text>{formatTRY(l.item.price * l.quantity)}</Text>
            </View>
          ))}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />
          <Row label="Ara toplam" value={formatTRY(cart.subtotal)} />
          <Row
            label="Teslimat"
            value={cart.deliveryFee ? formatTRY(cart.deliveryFee) : 'Ücretsiz'}
          />
          <Row label="Toplam" value={formatTRY(cart.total)} bold />
        </View>

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>Teslimat bilgileri</Text>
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
            style={[ui.input, { minHeight: 72, textAlignVertical: 'top' }]}
            placeholder="Açık adres (mahalle, sokak, bina no, daire, tarif)"
            value={address}
            onChangeText={setAddress}
            multiline
          />
          <TextInput
            style={ui.input}
            placeholder="Restorana not (isteğe bağlı)"
            value={note}
            onChangeText={setNote}
            maxLength={300}
          />
        </View>

        <View style={{ gap: 8 }}>
          <Text style={ui.h2}>Ödeme</Text>
          {ENABLED_PAYMENT_METHODS.map((m) => (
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
              <Text>{PAYMENT_METHOD_LABELS_TR[m]}</Text>
            </Pressable>
          ))}
          <Text style={ui.muted}>Online kartla ödeme yakında.</Text>
        </View>

        {error ? <Text style={ui.error}>{error}</Text> : null}
        <Button
          label={`Siparişi ver · ${formatTRY(cart.total)}`}
          onPress={submit}
          loading={submitting}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const style = bold ? { fontWeight: '700' as const, fontSize: 16 } : ui.muted;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={style}>{label}</Text>
      <Text style={style}>{value}</Text>
    </View>
  );
}
