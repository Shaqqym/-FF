import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../Text';
import { formatCountdown, orderTimeline, type OrderDto, type ReviewDto } from '@uff/shared';
import { api } from '../api';
import { Button, Stars, useTicker } from '../components';
import { colors, ui } from '../theme';

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Istanbul',
  });

/** Hazırlanma ve teslimat için canlı geri sayım */
export function CountdownCard({ order }: { order: OrderDto }) {
  const live = ['PENDING', 'ACCEPTED', 'PREPARING', 'ON_THE_WAY'].includes(order.status);
  const now = useTicker(live);
  if (!live) return null;
  const { readyAt, deliverAt } = orderTimeline(order);

  if (order.status === 'PENDING' || order.status === 'ACCEPTED') {
    return (
      <View style={[ui.card, { gap: 4, backgroundColor: colors.brandSoft, borderColor: colors.brand }]}>
        <Text style={{ fontWeight: '700', color: colors.brand }}>⏱ Tahmini süre</Text>
        <Text style={ui.muted}>
          Restoran onaylayınca geri sayım başlar: yaklaşık {order.prepMinutes} dk hazırlanma, toplam{' '}
          {order.etaMinutes} dk içinde kapında.
        </Text>
      </View>
    );
  }

  const prepLeft = formatCountdown(readyAt - now);
  const deliverLeft = formatCountdown(deliverAt - now);
  const preparing = order.status === 'PREPARING';
  return (
    <View style={[ui.card, { gap: 12, backgroundColor: colors.brandSoft, borderColor: colors.brand }]}>
      <Row
        icon="👨‍🍳"
        title="Hazırlanıyor"
        done={!preparing}
        value={!preparing ? 'Hazır' : prepLeft ?? 'Birazdan hazır'}
        hint={preparing ? `Tahmini ${clock(readyAt)}` : undefined}
      />
      <Row
        icon="🛵"
        title="Teslimat"
        value={deliverLeft ?? 'Kurye çok yakında'}
        hint={`Tahmini varış ${clock(deliverAt)}`}
      />
    </View>
  );
}

function Row({
  icon,
  title,
  value,
  hint,
  done,
}: {
  icon: string;
  title: string;
  value: string;
  hint?: string;
  done?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Text style={{ fontSize: 26 }}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700' }}>{title}</Text>
        {hint ? <Text style={ui.muted}>{hint}</Text> : null}
      </View>
      <Text
        style={{
          fontSize: done ? 16 : 24,
          fontWeight: '800',
          color: done ? colors.success : colors.brand,
          fontVariant: ['tabular-nums'],
        }}
      >
        {done ? '✓ ' : ''}
        {value}
      </Text>
    </View>
  );
}

export { GameCard } from './Games';

/** Teslim edilen siparişi ve restoranı puanla, yorum yaz */
export function ReviewCard({ orderId, onSaved }: { orderId: string; onSaved?: () => void }) {
  const [existing, setExisting] = useState<ReviewDto | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [restaurantRating, setRestaurantRating] = useState(0);
  const [orderRating, setOrderRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .myReview(orderId)
      .then((r) => {
        setExisting(r);
        if (r) {
          setRestaurantRating(r.restaurantRating);
          setOrderRating(r.orderRating);
          setComment(r.comment ?? '');
        }
      })
      .catch(() => setExisting(null));
  }, [orderId]);

  async function save() {
    setError(null);
    if (!restaurantRating || !orderRating) return setError('Restorana ve siparişe yıldız ver');
    setBusy(true);
    try {
      setExisting(
        await api.review(orderId, {
          restaurantRating,
          orderRating,
          comment: comment.trim() || null,
        }),
      );
      setEditing(false);
      onSaved?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (existing === undefined) return null;

  if (existing && !editing) {
    return (
      <View style={[ui.card, { gap: 6 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={ui.h2}>Değerlendirmen</Text>
          <Pressable onPress={() => setEditing(true)} hitSlop={8}>
            <Text style={{ color: colors.brand, fontWeight: '700' }}>Düzenle</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Text style={ui.muted}>Restoran</Text>
          <Stars value={existing.restaurantRating} />
          <Text style={ui.muted}> Sipariş</Text>
          <Stars value={existing.orderRating} />
        </View>
        {existing.comment ? <Text>{existing.comment}</Text> : null}
        {existing.reply ? (
          <View style={{ backgroundColor: colors.brandSoft, borderRadius: 10, padding: 10 }}>
            <Text style={{ fontWeight: '700' }}>Restoranın cevabı</Text>
            <Text>{existing.reply}</Text>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[ui.card, { gap: 10 }]}>
      <Text style={ui.h2}>Siparişini değerlendir</Text>
      <View style={{ gap: 4 }}>
        <Text style={ui.muted}>Restoran (hız, iletişim, paketleme)</Text>
        <Stars value={restaurantRating} onChange={setRestaurantRating} size={30} />
      </View>
      <View style={{ gap: 4 }}>
        <Text style={ui.muted}>Sipariş (lezzet, sıcaklık)</Text>
        <Stars value={orderRating} onChange={setOrderRating} size={30} />
      </View>
      <TextInput
        style={[ui.input, { minHeight: 70, textAlignVertical: 'top' }]}
        placeholder="Yorumun (isteğe bağlı)"
        value={comment}
        onChangeText={setComment}
        multiline
        maxLength={600}
      />
      {error ? <Text style={ui.error}>{error}</Text> : null}
      <Button label={existing ? 'Güncelle' : 'Gönder'} loading={busy} onPress={() => void save()} />
    </View>
  );
}
