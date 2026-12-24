import { useCallback } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '../Text';
import {
  GAME_WIN_POINTS,
  MIN_POINTS_TO_SPEND,
  POINT_REASON_LABELS_TR,
  POINT_VALUE_KURUS,
  POINTS_NAME,
  formatTRY,
} from '@uff/shared';
import { api } from '../api';
import { ErrorView, Loading } from '../components';
import { formatOrderTime } from '../format';
import { useSession } from '../session';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';
import { AuthForm } from './AuthForm';

/** Puanlarım sekmesi (eski "Cüzdan" sekmesinin yerine) */
export function PointsScreen() {
  const { customer } = useSession();
  if (!customer) {
    return (
      <ScrollView style={ui.screen} contentContainerStyle={{ padding: 16 }}>
        <AuthForm intro={`Puanlarını görmek ve ${POINTS_NAME} biriktirmek için giriş yap.`} />
      </ScrollView>
    );
  }
  return <PointsBody />;
}

/**
 * Puanlarım: oyun, davet ve kampanya ödülü puanlar.
 * Cüzdan/bakiye değildir: para yüklenemez, nakde çevrilemez, karttan iade buraya
 * yapılmaz (ödeme kuruluşu kuralı). Yalnızca siparişte indirim olarak kullanılır.
 */
function PointsBody() {
  const { data, error, loading, reload } = useAsync(() => api.points(), []);
  const refresh = useCallback(() => void reload(), [reload]);

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView message={error} onRetry={refresh} />;
  if (!data) return null;

  const progress = Math.min(1, data.balance / MIN_POINTS_TO_SPEND);

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
    >
      <Text style={ui.title}>Puanlarım</Text>
      <View style={[ui.card, { backgroundColor: colors.brand, borderColor: colors.brand, gap: 6 }]}>
        <Text style={{ color: colors.onBrandMuted }}>Puanların</Text>
        <Text style={{ color: '#fff', fontSize: 40, fontWeight: '900' }}>
          {data.balance} {POINTS_NAME}
        </Text>
        <View
          style={{
            height: 8,
            backgroundColor: 'rgba(255,255,255,0.3)',
            borderRadius: 999,
            overflow: 'hidden',
            marginTop: 6,
          }}
        >
          <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: '#fff' }} />
        </View>
        <Text style={{ color: '#fff', fontWeight: '600' }}>
          {data.canSpend
            ? `Siparişinde ${formatTRY(data.balanceValue)} indirim olarak kullanabilirsin. Sepette "${POINTS_NAME} kullan"ı seç.`
            : `İndirim olarak kullanmak için ${MIN_POINTS_TO_SPEND - data.balance} ${POINTS_NAME} daha topla.`}
        </Text>
      </View>

      <View style={[ui.card, { gap: 6 }]}>
        <Text style={ui.h2}>Nasıl {POINTS_NAME} kazanırım?</Text>
        <Text style={ui.muted}>
          • Her teslim edilen siparişten sonra sipariş ekranında 1 oyun hakkın açılır. Oyunu kazanırsan{' '}
          {GAME_WIN_POINTS} {POINTS_NAME} kazanırsın.
        </Text>
        <Text style={ui.muted}>• Arkadaşını davet edersen ya da ÜFF kampanyalarından da kazanırsın.</Text>
        <Text style={ui.muted}>
          • {MIN_POINTS_TO_SPEND} {POINTS_NAME} olunca siparişinde indirim olarak kullanabilirsin (1 {POINTS_NAME} ={' '}
          {formatTRY(POINT_VALUE_KURUS)} indirim).
        </Text>
        <Text style={[ui.muted, { fontSize: 12 }]}>
          {POINTS_NAME} bir ödül puanıdır: satın alınamaz, para yüklenemez, nakde çevrilemez ve
          başkasına aktarılamaz. Online ödemelerin iadesi her zaman ödemeyi yaptığın karta yapılır.
        </Text>
      </View>

      <View style={[ui.card, { gap: 8 }]}>
        <Text style={ui.h2}>Puan geçmişi</Text>
        {data.entries.length === 0 ? (
          <Text style={ui.muted}>Henüz hareket yok.</Text>
        ) : (
          data.entries.map((e) => (
            <View
              key={e.id}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                borderTopWidth: 1,
                borderTopColor: colors.border,
                paddingTop: 8,
              }}
            >
              <View>
                <Text style={{ fontWeight: '600' }}>{POINT_REASON_LABELS_TR[e.reason]}</Text>
                <Text style={ui.muted}>{formatOrderTime(e.createdAt)}</Text>
              </View>
              <Text
                style={{
                  fontWeight: '800',
                  color: e.amount > 0 ? colors.success : colors.danger,
                }}
              >
                {e.amount > 0 ? '+' : ''}
                {e.amount}
              </Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}
