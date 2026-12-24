import { useState } from 'react';
import { ActivityIndicator, Platform, Share, View } from 'react-native';
import { POINTS_NAME, formatTRY, type ReferralSummaryDto } from '@uff/shared';
import { api } from '../api';
import { Button, MenuGroup, MenuRow, Notice, SecondaryButton, SectionLabel } from '../components';
import { SITE_URL } from '../site';
import { Text } from '../Text';
import { colors, shadow, ui } from '../theme';
import { useAsync } from '../useAsync';

/** Paylaşılan davet mesajı */
export function inviteMessage(s: Pick<ReferralSummaryDto, 'code' | 'rewardPoints'>) {
  const link = SITE_URL || (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '');
  return (
    `ÜFF ile yemek sipariş et! Üye olurken davet kodumu yaz: ${s.code}` +
    (link ? `\n${link}` : '')
  );
}

/** Telefonda paylaşım menüsü; web'de tarayıcı paylaşımı ya da panoya kopyalama */
async function shareInvite(s: ReferralSummaryDto): Promise<string | null> {
  const message = inviteMessage(s);
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav?.share) {
      try {
        await nav.share({ text: message });
        return null;
      } catch {
        // kullanıcı vazgeçti ya da desteklenmiyor: panoya kopyala
      }
    }
    if (nav?.clipboard) {
      await nav.clipboard.writeText(message);
      return 'Davet mesajı kopyalandı, istediğin yere yapıştırabilirsin.';
    }
    return null;
  }
  await Share.share({ message });
  return null;
}

/** Hesabım > Arkadaşını davet et */
export function ReferralSection() {
  const { data, error, loading, reload } = useAsync(() => api.referral(), []);
  const [info, setInfo] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  if (loading && !data) return <ActivityIndicator color={colors.brand} style={{ marginTop: 24 }} />;
  if (error || !data)
    return (
      <>
        <Notice text={error ?? 'Davet bilgisi alınamadı'} tone="danger" />
        <SecondaryButton label="Tekrar dene" onPress={reload} />
      </>
    );

  async function share() {
    setInfo(null);
    setShareError(null);
    try {
      setInfo(await shareInvite(data!));
    } catch (e) {
      setShareError((e as Error).message);
    }
  }

  return (
    <>
      <View style={[ui.card, shadow(2), { backgroundColor: colors.brandSoft, borderColor: colors.brand, gap: 6 }]}>
        <Text style={{ fontSize: 28 }}>🎁</Text>
        <Text style={{ fontWeight: '800', fontSize: 18 }}>
          Arkadaşını davet et, {data.rewardPoints} {POINTS_NAME} kazan
        </Text>
        <Text style={ui.muted}>
          Arkadaşın üye olurken senin kodunu yazsın. {formatTRY(data.minOrderAmount)} ve üzeri ilk siparişi teslim
          edilince puanlarına {data.rewardPoints} {POINTS_NAME} eklenir.
        </Text>
      </View>

      <View style={[ui.card, { alignItems: 'center', gap: 6 }]}>
        <Text style={ui.muted}>Davet kodun</Text>
        <Text selectable style={{ fontSize: 32, fontWeight: '800', letterSpacing: 6, color: colors.brand }}>
          {data.code}
        </Text>
      </View>
      <Button label="Kodumu paylaş" onPress={() => void share()} />
      {info ? <Notice text={info} /> : null}
      {shareError ? <Notice text={shareError} tone="danger" /> : null}

      <SectionLabel>Davetlerin</SectionLabel>
      <MenuGroup>
        <MenuRow icon="👥" title="Davet ettiğin arkadaş" subtitle={`${data.invitedCount} kişi`} right={<View />} />
        <MenuRow
          icon="💰"
          title={`Kazandığın ${POINTS_NAME}`}
          subtitle={`${data.earnedPoints} ${POINTS_NAME} (${data.rewardedCount} davet)`}
          right={<View />}
          last={!data.invited.length}
        />
        {data.invited.map((f, i) => (
          <MenuRow
            key={`${f.name}-${f.joinedAt}`}
            icon={f.rewarded ? '✅' : '⏳'}
            title={f.name}
            subtitle={
              f.rewarded
                ? `Ödül kazandın · üyelik ${new Date(f.joinedAt).toLocaleDateString('tr-TR')}`
                : `İlk ${formatTRY(data.minOrderAmount)}+ siparişi bekleniyor`
            }
            right={<View />}
            last={i === data.invited.length - 1}
          />
        ))}
      </MenuGroup>
      <Text style={[ui.muted, { fontSize: 12 }]}>
        Ödül her arkadaş için bir kez verilir. Sepet tutarı (teslimat ücreti hariç) sayılır; iptal ya da iade edilen
        siparişler sayılmaz. Kendi kodunu kullanamazsın; daha önce sipariş vermiş ya da silinmiş bir hesabın
        numarasıyla açılan üyelikler davet sayılmaz.
      </Text>
    </>
  );
}
