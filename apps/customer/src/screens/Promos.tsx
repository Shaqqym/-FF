import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../Text';
import {
  GAME_WIN_POINTS,
  POINTS_NAME,
  REFERRAL_REWARD_POINTS,
  formatTRY,
  platformCampaignLabel,
  platformCampaignShort,
  type PlatformCampaignDto,
} from '@uff/shared';
import { peekPendingCoupon, setPendingCoupon } from '../coupon';
import { colors, shadow, ui } from '../theme';

/**
 * Müşterinin gözüne sokulan ÜFF fırsatları: ÜFF kampanyaları, açık kuponlar,
 * "Sipariş ver, oyna, kazan" ve "Davet et, kazan".
 */

const CARD_W = 260;

function PromoCard({
  bg,
  fg,
  big,
  title,
  sub,
  chip,
  onPress,
}: {
  bg: string;
  fg: string;
  big: string;
  title: string;
  sub: string;
  chip?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        {
          width: CARD_W,
          backgroundColor: bg,
          borderRadius: 18,
          padding: 16,
          gap: 4,
          ...shadow(1),
        },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      <Text style={{ color: colors.gold, fontSize: 24, fontWeight: '900' }} numberOfLines={1}>
        {big}
      </Text>
      <Text style={{ color: fg, fontWeight: '800', fontSize: 15 }} numberOfLines={2}>
        {title}
      </Text>
      <Text style={{ color: fg, opacity: 0.85, fontSize: 13 }} numberOfLines={2}>
        {sub}
      </Text>
      {chip ? (
        <Text
          style={{
            alignSelf: 'flex-start',
            marginTop: 6,
            backgroundColor: colors.gold,
            color: colors.onGold,
            fontWeight: '900',
            fontSize: 13,
            letterSpacing: 1,
            borderRadius: 8,
            paddingHorizontal: 10,
            paddingVertical: 4,
            overflow: 'hidden',
          }}
        >
          {chip}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Ana sayfa vitrini: kampanyalar, kuponlar, oyun ve davet kartları yan yana */
export function PromoCarousel({
  campaigns,
  onOpenDeals,
  onOpenReferral,
}: {
  campaigns: PlatformCampaignDto[];
  onOpenDeals: () => void;
  onOpenReferral: () => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={[ui.h2, { fontSize: 20 }]}>🔥 ÜFF fırsatları</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 4 }}>
        {campaigns.map((c) => (
          <PromoCard
            key={c.id}
            bg={colors.brand}
            fg="#fff"
            big={`🎁 ${platformCampaignShort(c, formatTRY).toLocaleUpperCase('tr-TR')}`}
            title={c.title}
            sub={`${platformCampaignLabel(c, formatTRY)}${c.restaurantIds.length ? ' · seçili restoranlarda' : ''}`}
            chip={c.code ? `🎟️ KUPON: ${c.code}` : undefined}
            onPress={onOpenDeals}
          />
        ))}
        <PromoCard
          bg="#5b2a86"
          fg="#fff"
          big={`🎮 ${GAME_WIN_POINTS} ${POINTS_NAME}`}
          title="Sipariş ver, oyna, kazan"
          sub="Her teslim edilen siparişte 1 oyun hakkı. Kazan, puanlarına eklensin."
          onPress={onOpenDeals}
        />
        <PromoCard
          bg="#0f6e56"
          fg="#fff"
          big={`🤝 ${REFERRAL_REWARD_POINTS} ${POINTS_NAME}`}
          title="Davet et, kazan"
          sub="Davet kodunu paylaş; arkadaşın ilk siparişini alınca kazan."
          onPress={onOpenReferral}
        />
      </ScrollView>
    </View>
  );
}

/** Restoran kartı kapağının altına bindirilen ÜFF kampanya şeridi */
export function CoverPromoBar({ campaigns }: { campaigns: PlatformCampaignDto[] }) {
  const top = campaigns[0];
  if (!top) return null;
  const more = campaigns.length - 1;
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(122,24,44,0.92)',
        paddingHorizontal: 12,
        paddingVertical: 6,
        paddingRight: 110,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
      }}
    >
      <Text style={{ color: colors.gold, fontWeight: '900', fontSize: 13 }} numberOfLines={1}>
        🎁 ÜFF: {platformCampaignShort(top, formatTRY)}
        {top.code ? ` · Kupon ${top.code}` : ''}
        {more > 0 ? `  +${more}` : ''}
      </Text>
    </View>
  );
}

/** Restoran sayfası: ÜFF kampanyaları ve kuponlar ("Kuponu kullan" sepette uygular) */
export function RestaurantPromos({
  campaigns,
  onOpenReferral,
}: {
  campaigns: PlatformCampaignDto[];
  onOpenReferral?: () => void;
}) {
  const [pending, setPending] = useState(peekPendingCoupon());
  return (
    <View style={{ gap: 10 }}>
      {campaigns.map((c) => {
        const chosen = !!c.code && pending === c.code;
        return (
          <View key={c.id} style={[ui.card, { backgroundColor: colors.brand, borderColor: colors.gold, borderWidth: 2, gap: 4 }]}>
            <Text style={{ fontWeight: '900', color: colors.gold, fontSize: 22 }}>
              🎁 {platformCampaignShort(c, formatTRY).toLocaleUpperCase('tr-TR')}
            </Text>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{c.title}</Text>
            <Text style={{ color: colors.onBrandMuted }}>
              {platformCampaignLabel(c, formatTRY)} · ÜFF'ten, restoran kampanyasıyla birlikte geçerli.
            </Text>
            {c.description ? <Text style={{ color: colors.onBrandMuted }}>{c.description}</Text> : null}
            {c.code ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
                <Text
                  style={{
                    backgroundColor: '#fff',
                    color: colors.brand,
                    fontWeight: '900',
                    letterSpacing: 1.5,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderStyle: 'dashed',
                    borderColor: colors.gold,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    overflow: 'hidden',
                  }}
                >
                  🎟️ {c.code}
                </Text>
                <Pressable
                  onPress={() => {
                    const next = chosen ? null : c.code!;
                    setPendingCoupon(next);
                    setPending(next);
                  }}
                  style={{ backgroundColor: colors.gold, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 }}
                >
                  <Text style={{ color: colors.onGold, fontWeight: '900' }}>
                    {chosen ? '✓ Sepette uygulanacak' : 'Kuponu kullan'}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Text style={{ color: colors.gold, fontWeight: '700', marginTop: 2 }}>
                ✓ Koşulu sağlayan sepette kendiliğinden uygulanır
              </Text>
            )}
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <View style={[ui.card, { flex: 1, minWidth: 150, backgroundColor: '#f1e9f9', borderColor: '#5b2a86', gap: 2 }]}>
          <Text style={{ fontWeight: '900', color: '#5b2a86' }}>🎮 Sipariş ver, oyna, kazan</Text>
          <Text style={[ui.muted, { fontSize: 13 }]}>
            Bu siparişten sonra oyun hakkın açılır, kazanırsan {GAME_WIN_POINTS} {POINTS_NAME}.
          </Text>
        </View>
        <Pressable
          onPress={onOpenReferral}
          disabled={!onOpenReferral}
          style={[ui.card, { flex: 1, minWidth: 150, backgroundColor: '#e3f4ee', borderColor: '#0f6e56', gap: 2 }]}
        >
          <Text style={{ fontWeight: '900', color: '#0f6e56' }}>🤝 Davet et, {REFERRAL_REWARD_POINTS} {POINTS_NAME} kazan ›</Text>
          <Text style={[ui.muted, { fontSize: 13 }]}>Arkadaşın ilk siparişini alınca puanlarına eklenir.</Text>
        </Pressable>
      </View>
    </View>
  );
}
