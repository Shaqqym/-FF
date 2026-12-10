import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import {
  GAME_MAX_ATTEMPTS,
  GAME_TIME_LIMIT_SECONDS,
  GAME_WIN_POINTS,
  MIN_POINTS_TO_SPEND,
  formatCountdown,
  orderTimeline,
  type GameStateDto,
  type OrderDto,
  type ReviewDto,
} from '@uff/shared';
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

/** Teslimattan sonra kelime bulmacası: kazanırsan puan */
export function GameCard({ orderId, onWin }: { orderId: string; onWin?: () => void }) {
  const [state, setState] = useState<GameStateDto | null>(null);
  const [guess, setGuess] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState(Date.now());
  const now = useTicker(state?.status === 'PLAYING');

  useEffect(() => {
    api
      .game(orderId)
      .then((s) => {
        setState(s);
        setStartedAt(Date.now());
      })
      .catch(() => undefined);
  }, [orderId]);

  const secondsLeft =
    state?.status === 'PLAYING'
      ? Math.max(0, (state.secondsLeft ?? 0) - Math.floor((now - startedAt) / 1000))
      : 0;

  // Süre bitince sunucudan sonucu al
  useEffect(() => {
    if (state?.status === 'PLAYING' && secondsLeft === 0)
      void api.game(orderId).then(setState, () => undefined);
  }, [secondsLeft, state?.status, orderId]);

  async function run(fn: () => Promise<GameStateDto>) {
    setBusy(true);
    setError(null);
    try {
      const s = await fn();
      setState(s);
      setStartedAt(Date.now());
      if (s.status === 'WON') onWin?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!state || state.status === 'UNAVAILABLE') return null;

  return (
    <View style={[ui.card, { gap: 10, borderColor: '#f79009' }]}>
      <Text style={ui.h2}>🧩 Sipariş bulmacası</Text>
      {state.status === 'AVAILABLE' ? (
        <>
          <Text style={ui.muted}>
            Karışık harflerden yemeğin adını bul, {GAME_WIN_POINTS} puan kazan! {GAME_MAX_ATTEMPTS} tahmin
            hakkın ve {GAME_TIME_LIMIT_SECONDS} saniyen var. {MIN_POINTS_TO_SPEND} puana
            ulaşınca siparişini puanla ödeyebilirsin.
          </Text>
          <Button label="Bulmacayı başlat" loading={busy} onPress={() => void run(() => api.startGame(orderId))} />
        </>
      ) : state.status === 'PLAYING' ? (
        <>
          {state.hint ? <Text style={ui.muted}>İpucu: {state.hint}</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {state.letters?.map((l, i) => (
              <Pressable
                key={i}
                onPress={() => setGuess((g) => g + l)}
                style={{
                  width: 36,
                  height: 40,
                  borderRadius: 8,
                  backgroundColor: colors.brandSoft,
                  borderWidth: 1,
                  borderColor: colors.brand,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: 18, fontWeight: '800', color: colors.brand }}>{l}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              style={[ui.input, { flex: 1, letterSpacing: 2, fontWeight: '700' }]}
              value={guess}
              onChangeText={setGuess}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder={`${state.length} harf`}
              maxLength={30}
            />
            <Pressable onPress={() => setGuess('')} hitSlop={8}>
              <Text style={{ color: colors.muted, fontWeight: '700' }}>Sil</Text>
            </Pressable>
          </View>
          <Text style={ui.muted}>
            Kalan hak: {state.attemptsLeft} · Süre: {secondsLeft} sn
          </Text>
          {state.message ? <Text style={ui.error}>{state.message}</Text> : null}
          {error ? <Text style={ui.error}>{error}</Text> : null}
          <Button
            label="Tahmin et"
            loading={busy}
            disabled={!guess.trim() || secondsLeft === 0}
            onPress={() =>
              void run(async () => {
                const s = await api.guess(orderId, guess);
                setGuess('');
                return s;
              })
            }
          />
        </>
      ) : state.status === 'WON' ? (
        <Text style={{ fontWeight: '700', color: colors.success }}>
          🎉 Bildin: {state.answer}! Cüzdanına {state.pointsAwarded} puan eklendi.
        </Text>
      ) : (
        <Text style={ui.muted}>
          Bu sefer olmadı, doğru cevap {state.answer} idi. Bir sonraki siparişte tekrar dene!
        </Text>
      )}
    </View>
  );
}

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
