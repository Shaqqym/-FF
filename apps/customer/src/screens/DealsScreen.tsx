import { useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '../Text';
import {
  LAUNCH_CITY,
  GAME_WIN_POINTS,
  PACKAGE_SIZE_INFO,
  POINTS_NAME,
  campaignLabel,
  platformCampaignLabel,
  formatCountdown,
  formatTRY,
  isPackageLive,
  type RestaurantSummary,
} from '@uff/shared';
import { api, photoUrl } from '../api';
import type { Cart } from '../cart';
import { ErrorView, Loading, useTicker } from '../components';
import { colors, ui } from '../theme';
import { useAsync } from '../useAsync';

/** Fırsatlar: sürpriz paketler (rafta kalmasın), ÜFF ve restoran kampanyaları */
export function DealsScreen({
  cart,
  onOpenRestaurant,
}: {
  cart: Cart;
  onOpenRestaurant: (r: RestaurantSummary) => void;
}) {
  const { data, error, loading, reload } = useAsync(
    () =>
      Promise.all([
        api.surprisePackages(LAUNCH_CITY.slug),
        api.campaigns(LAUNCH_CITY.slug),
        api.platformCampaigns().catch(() => []),
      ]).then(([packages, campaigns, platform]) => ({ packages, campaigns, platform })),
    [],
  );
  const now = useTicker();
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  async function open(restaurantId: string) {
    setOpening(restaurantId);
    setOpenError(null);
    try {
      const { categories: _c, campaigns: _k, surprisePackages: _p, ...summary } =
        await api.restaurant(restaurantId);
      onOpenRestaurant(summary);
    } catch (e) {
      setOpenError((e as Error).message);
    } finally {
      setOpening(null);
    }
  }

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;

  const packages = (data?.packages ?? []).filter((p) => isPackageLive(p, now));
  const campaigns = data?.campaigns ?? [];
  const platform = data?.platform ?? [];

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}
    >
      <Text style={ui.title}>Fırsatlar</Text>
      {openError ? <Text style={ui.error}>{openError}</Text> : null}

      <View style={{ gap: 4 }}>
        <Text style={ui.h2}>🎁 Sürpriz paketler</Text>
        <Text style={ui.muted}>
          Restoranların gün sonunda kalan lezzetleri, normal fiyatın çok altında. Küçük paket 1
          porsiyon, orta paket 2-3 porsiyon, büyük paket 4+ porsiyon. Sınırlı adet ve süre!
        </Text>
      </View>
      {packages.length === 0 ? (
        <Text style={[ui.card, ui.muted]}>
          Şu an satışta sürpriz paket yok. Akşam saatlerinde tekrar bak.
        </Text>
      ) : (
        packages.map((p) => {
          const off = Math.round((1 - p.price / p.originalPrice) * 100);
          const cover = photoUrl(p.restaurantImageUrl);
          const inCart = cart.quantityOf(p.id);
          return (
            <Pressable
              key={p.id}
              onPress={() => void open(p.restaurantId)}
              style={[ui.card, { padding: 0, overflow: 'hidden', borderColor: '#f79009' }]}
            >
              {cover ? (
                <Image
                  source={{ uri: cover }}
                  style={{ width: '100%', aspectRatio: 3, backgroundColor: colors.brandSoft }}
                  resizeMode="cover"
                />
              ) : null}
              <View style={{ padding: 14, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[ui.h2, { flex: 1 }]}>{p.title}</Text>
                  <Text
                    style={{
                      backgroundColor: colors.gold,
                      color: colors.onGold,
                      fontWeight: '800',
                      borderRadius: 999,
                      paddingHorizontal: 8,
                      overflow: 'hidden',
                    }}
                  >
                    %{off}
                  </Text>
                </View>
                <Text style={{ fontWeight: '900', color: colors.warningText }}>
                  {PACKAGE_SIZE_INFO[p.size ?? 'MEDIUM'].icon} {PACKAGE_SIZE_INFO[p.size ?? 'MEDIUM'].label} ·{' '}
                  {PACKAGE_SIZE_INFO[p.size ?? 'MEDIUM'].portions}
                </Text>
                <Text style={{ fontWeight: '600' }}>{p.restaurantName}</Text>
                {p.description ? <Text style={ui.muted}>{p.description}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Text style={[ui.muted, { textDecorationLine: 'line-through' }]}>
                    {formatTRY(p.originalPrice)}
                  </Text>
                  <Text style={{ fontWeight: '800', color: colors.brand, fontSize: 17 }}>
                    {formatTRY(p.price)}
                  </Text>
                </View>
                <Text style={{ color: colors.danger, fontWeight: '600' }}>
                  ⏳ {formatCountdown(new Date(p.availableUntil).getTime() - now)} · Son{' '}
                  {p.remaining} adet
                </Text>
                <Text style={{ color: colors.brand, fontWeight: '700', marginTop: 4 }}>
                  {opening === p.restaurantId
                    ? 'Açılıyor…'
                    : inCart
                      ? `Sepetinde ${inCart} adet · Restorana git ›`
                      : 'Restorana git ve sepete ekle ›'}
                </Text>
              </View>
            </Pressable>
          );
        })
      )}

      {platform.length ? (
        <>
          <View style={{ gap: 4, marginTop: 12 }}>
            <Text style={ui.h2}>🎁 ÜFF kampanyaları</Text>
            <Text style={ui.muted}>
              ÜFF'ten, restoran kampanyalarıyla birlikte geçerli. Kodsuz olanlar sepette kendiliğinden, kuponlar kodu yazınca ya da dokununca uygulanır.
            </Text>
          </View>
          {platform.map((c) => (
            <View key={c.id} style={[ui.card, { gap: 2, backgroundColor: colors.brandSoft, borderColor: colors.gold }]}>
              <Text style={{ fontWeight: '800', color: colors.brand }}>🎁 {c.title}</Text>
              <Text>{platformCampaignLabel(c, formatTRY)}</Text>
              {c.restaurantIds.length ? <Text style={ui.muted}>Seçili restoranlarda</Text> : null}
              {c.code ? (
                <Text style={{ fontWeight: '900', color: colors.brand, letterSpacing: 1 }}>🎟️ Kupon kodu: {c.code}</Text>
              ) : null}
              {c.description ? <Text style={ui.muted}>{c.description}</Text> : null}
              {c.endsAt ? (
                <Text style={ui.muted}>
                  Son gün:{' '}
                  {new Date(c.endsAt).toLocaleDateString('tr-TR', {
                    day: 'numeric',
                    month: 'long',
                    timeZone: 'Europe/Istanbul',
                  })}
                </Text>
              ) : null}
            </View>
          ))}
        </>
      ) : null}

      <View style={{ gap: 4, marginTop: 12 }}>
        <Text style={ui.h2}>🏷️ Kampanyalar</Text>
        <Text style={ui.muted}>Kampanyanı sepette seçersin; koşulu sağlayan en iyi kampanya önceden seçili gelir.</Text>
      </View>
      {campaigns.length === 0 ? (
        <Text style={[ui.card, ui.muted]}>Şu an kampanya yok.</Text>
      ) : (
        campaigns.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => void open(c.restaurantId)}
            style={[ui.card, { gap: 2, backgroundColor: colors.brandSoft, borderColor: colors.brand }]}
          >
            <Text style={{ fontWeight: '800', color: colors.brand }}>{c.title}</Text>
            <Text style={{ fontWeight: '600' }}>{c.restaurantName}</Text>
            <Text>{campaignLabel(c, formatTRY)}</Text>
            {c.description ? <Text style={ui.muted}>{c.description}</Text> : null}
            {c.endsAt ? (
              <Text style={ui.muted}>
                Son gün:{' '}
                {new Date(c.endsAt).toLocaleDateString('tr-TR', {
                  day: 'numeric',
                  month: 'long',
                  timeZone: 'Europe/Istanbul',
                })}
              </Text>
            ) : null}
          </Pressable>
        ))
      )}

      <View style={[ui.card, { gap: 4, marginTop: 12 }]}>
        <Text style={ui.h2}>🎮 Oyna, kazan</Text>
        <Text style={ui.muted}>
          Her teslim edilen siparişten sonra 1 oyun hakkın açılır; oyun sürpriz (kelime bulmaca, emoji
          bilmece, bilgi yarışması, hızlı hesap, sayı avı, hafıza kartları). Kazanırsan{' '}
          {GAME_WIN_POINTS} {POINTS_NAME} puanlarına eklenir; 100 {POINTS_NAME} olunca siparişinde
          kullanabilirsin.
        </Text>
      </View>
    </ScrollView>
  );
}
