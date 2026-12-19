import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { POINTS_NAME, REFERRAL_REWARD_POINTS } from '@uff/shared';
import { Text } from '../Text';
import { MenuGroup, MenuRow, SectionLabel } from '../components';
import { usePrefs } from '../prefs';
import { useSession } from '../session';
import { hasSitePages, openSitePage } from '../site';
import { colors, shadow, ui } from '../theme';
import { WebFooter } from '../WebFooter';
import type { AccountSection } from './AccountSections';
import { AuthForm } from './AuthForm';
import { KvkkModal } from './Kvkk';

/** Ad soyaddan baş harfler (profil simgesi) */
export function initials(name: string | null | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '👤';
  return (parts[0]![0]! + (parts.length > 1 ? parts[parts.length - 1]![0]! : '')).toLocaleUpperCase('tr-TR');
}

const themeLabel = { light: 'Açık', dark: 'Koyu', system: 'Telefona göre' } as const;

export function AccountScreen({
  onHelp,
  onOpen,
}: {
  onHelp: () => void;
  onOpen: (section: AccountSection) => void;
}) {
  const { customer, signOut } = useSession();
  const prefs = usePrefs();
  const [showKvkk, setShowKvkk] = useState(false);

  const settingsRow = (
    <MenuRow
      icon="⚙️"
      title="Ayarlar"
      subtitle={`Tema: ${themeLabel[prefs.theme]} · Bildirimler ${prefs.notifications ? 'açık' : 'kapalı'}`}
      onPress={() => onOpen('settings')}
    />
  );

  if (!customer) {
    return (
      <ScrollView
        style={ui.screen}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[ui.card, shadow(1)]}>
          <AuthForm intro="Siparişlerini takip etmek ve adreslerini hatırlamak için giriş yap." />
        </View>
        <MenuGroup>
          {settingsRow}
          <MenuRow icon="💬" title="Yardım ve sık sorulanlar" onPress={onHelp} last={!hasSitePages} />
          {hasSitePages ? (
            <MenuRow icon="🔒" title="Gizlilik politikası" onPress={() => openSitePage('gizlilik')} last />
          ) : null}
        </MenuGroup>
        <WebFooter />
      </ScrollView>
    );
  }

  const p = customer.preferences;
  const prefSummary = p
    ? [p.campaignPush && 'Bildirim', p.campaignEmail && 'E-posta', p.campaignSms && 'SMS'].filter(Boolean).join(', ') ||
      'Kampanya duyurusu almıyorsun'
    : null;

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={{ paddingBottom: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      {/* Profil başlığı */}
      <View
        style={{
          backgroundColor: colors.header,
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: 36,
          borderBottomLeftRadius: 28,
          borderBottomRightRadius: 28,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 30,
              backgroundColor: 'rgba(255,255,255,0.16)',
              borderWidth: 2,
              borderColor: 'rgba(255,255,255,0.35)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: colors.onBrand, fontSize: 22, fontWeight: '800' }}>{initials(customer.name)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.onBrand, fontSize: 20, fontWeight: '800' }} numberOfLines={1}>
              {customer.name ?? 'ÜFF müşterisi'}
            </Text>
            <Text style={{ color: colors.onBrandMuted }}>{customer.phone}</Text>
            {customer.email ? (
              <Text style={{ color: colors.onBrandMuted }} numberOfLines={1}>
                {customer.email}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      <View style={{ paddingHorizontal: 16, marginTop: -20, gap: 10 }}>
        <View
          style={[
            ui.card,
            shadow(2),
            { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderColor: colors.card },
          ]}
        >
          <Text style={{ fontSize: 22 }}>🛡️</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800' }}>Hesabın güvende</Text>
            <Text style={[ui.muted, { fontSize: 13 }]}>
              Kart bilgilerin ÜFF'te değil, lisanslı ödeme kuruluşu iyzico'da saklanır. Girişlerini Güvenlik'ten
              izleyebilirsin.
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => onOpen('referral')}
          style={[ui.card, shadow(1), { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.brandSoft, borderColor: colors.brand }]}
        >
          <Text style={{ fontSize: 26 }}>🎁</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: colors.brand }}>
              Arkadaşını davet et, {REFERRAL_REWARD_POINTS} {POINTS_NAME} kazan ›
            </Text>
            <Text style={[ui.muted, { fontSize: 13 }]}>Davet kodunu paylaş, arkadaşın ilk siparişini verince kazan.</Text>
          </View>
        </Pressable>

        {!customer.email ? (
          <Pressable
            onPress={() => onOpen('email')}
            style={[ui.card, { backgroundColor: colors.brandSoft, borderColor: colors.brand, gap: 2 }]}
          >
            <Text style={{ fontWeight: '800', color: colors.brand }}>✉️ E-posta adresini ekle ›</Text>
            <Text style={ui.muted}>Sipariş özetleri ve hesap güvenliği bildirimleri için.</Text>
          </Pressable>
        ) : null}

        <SectionLabel>Hesap</SectionLabel>
        <MenuGroup>
          <MenuRow icon="👤" title="Kullanıcı bilgileri" subtitle="Ad soyad, telefon, üyelik, hesabı sil" onPress={() => onOpen('profile')} />
          <MenuRow icon="📍" title="Adreslerim" subtitle="Ev, iş ve diğer teslimat adreslerin" onPress={() => onOpen('addresses')} />
          <MenuRow icon="💳" title="Kayıtlı kartlarım" subtitle="iyzico'da güvenle saklanan kartların" onPress={() => onOpen('cards')} />
          <MenuRow
            icon="📱"
            title="Telefon değişikliği"
            subtitle={customer.phone}
            onPress={() => onOpen('phone')}
          />
          <MenuRow
            icon="✉️"
            title="E-posta değişikliği"
            subtitle={customer.email ?? 'E-posta eklenmemiş'}
            onPress={() => onOpen('email')}
            last
          />
        </MenuGroup>

        <SectionLabel>Tercihler ve güvenlik</SectionLabel>
        <MenuGroup>
          <MenuRow icon="📣" title="Duyuru tercihleri" subtitle={prefSummary} onPress={() => onOpen('preferences')} />
          <MenuRow
            icon="🔐"
            title="Güvenlik"
            subtitle="Şifre değişikliği, giriş geçmişi, hesabı silme"
            onPress={() => onOpen('security')}
          />
          {settingsRow}
        </MenuGroup>

        <SectionLabel>Destek</SectionLabel>
        <MenuGroup>
          <MenuRow
            icon="💬"
            title="Yardım ve şikayet merkezi"
            subtitle="Sorun bildir, sık sorulanlara bak"
            onPress={onHelp}
          />
          <MenuRow
            icon="📄"
            title="KVKK Aydınlatma Metni"
            subtitle={
              customer.kvkkAcceptedAt
                ? `Onayladın: ${new Date(customer.kvkkAcceptedAt).toLocaleDateString('tr-TR')}`
                : 'Kişisel verilerinin nasıl işlendiği'
            }
            onPress={() => setShowKvkk(true)}
            last={!hasSitePages}
          />
          {hasSitePages ? (
            <>
              <MenuRow icon="🔒" title="Gizlilik politikası" onPress={() => openSitePage('gizlilik')} />
              <MenuRow icon="🌐" title="Destek sayfası" subtitle="İletişim bilgileri" onPress={() => openSitePage('destek')} last />
            </>
          ) : null}
        </MenuGroup>
        <KvkkModal visible={showKvkk} onClose={() => setShowKvkk(false)} />

        <MenuGroup>
          <MenuRow icon="🚪" title="Çıkış yap" danger onPress={() => void signOut()} right={<View />} />
          <MenuRow icon="🗑️" title="Hesabımı sil" danger onPress={() => onOpen('profile')} last />
        </MenuGroup>
      </View>
      <WebFooter />
    </ScrollView>
  );
}
