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
import { ErrorView, LinkButton, Loading } from '../components';
import { formatOrderTime } from '../format';
import { useSession } from '../session';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';
import { AuthForm } from './AuthForm';

/** Cüzdan: oyunlardan ve iadelerden gelen ÜFFpara ve hareketler */
export function WalletScreen({ onOpenOrders }: { onOpenOrders: () => void }) {
  const { customer } = useSession();
  const { data, error, loading, reload } = useAsync(
    () => (customer ? api.wallet() : Promise.resolve(null)),
    [customer?.id],
  );
  const refresh = useCallback(() => void reload(), [reload]);

  if (!customer) {
    return (
      <ScrollView style={ui.screen} contentContainerStyle={{ padding: 16 }}>
        <AuthForm intro="Cüzdanını görmek ve ÜFFpara biriktirmek için giriş yap." />
      </ScrollView>
    );
  }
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
      <Text style={ui.title}>Cüzdan</Text>

      <View style={[ui.card, { backgroundColor: colors.brand, borderColor: colors.brand, gap: 6 }]}>
        <Text style={{ color: colors.onBrandMuted }}>{POINTS_NAME} bakiyen</Text>
        <Text style={{ color: '#fff', fontSize: 40, fontWeight: '900' }}>
          {data.balance} {POINTS_NAME}
        </Text>
        <Text style={{ color: '#fff' }}>≈ {formatTRY(data.balanceValue)} değerinde</Text>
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
            ? `Siparişinde kullanabilirsin! Sepette "${POINTS_NAME} kullan"ı seç.`
            : `Harcamak için ${MIN_POINTS_TO_SPEND - data.balance} ${POINTS_NAME} daha topla.`}
        </Text>
      </View>

      <View style={[ui.card, { gap: 6 }]}>
        <Text style={ui.h2}>Nasıl {POINTS_NAME} kazanırım?</Text>
        <Text style={ui.muted}>
          • Her teslim edilen siparişten sonra sipariş ekranında 1 oyun hakkın açılır. Oyun her seferinde
          rastgele gelir.
        </Text>
        <Text style={ui.muted}>
          • Oyunu kazanırsan {GAME_WIN_POINTS} {POINTS_NAME} kazanırsın.
        </Text>
        <Text style={ui.muted}>
          • Online ödediğin bir sipariş iptal olursa iadeyi kartın yerine buraya alabilirsin.
        </Text>
        <Text style={ui.muted}>
          • 1 {POINTS_NAME} = {formatTRY(POINT_VALUE_KURUS)}. {MIN_POINTS_TO_SPEND} {POINTS_NAME}{' '}
          olunca siparişinde kullanabilirsin.
        </Text>
        <LinkButton label="Siparişlerime git" onPress={onOpenOrders} />
      </View>

      <View style={[ui.card, { gap: 8 }]}>
        <Text style={ui.h2}>Hareketler</Text>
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
