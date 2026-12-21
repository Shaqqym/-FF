import { Image, Platform, View } from 'react-native';
import { Text } from './Text';
import { COMPANY_INFO, LEGAL_PAGES } from '@uff/shared';

/** iyzico'nun resmi logo paketi (footer bandı: iyzico ile Öde, Mastercard, Visa, Amex, Troy) */
const IYZICO_BAND = require('../assets/payment/iyzico-logo-band.png');
import { colors, ui } from './theme';

/** react-native-web <Text href> ile gerçek <a> bağlantısı üretir (tipi RN'de yok) */
const link = (href: string) => ({ href, role: 'link' }) as object;

/**
 * Web sitesinin alt bilgisi: yasal sayfa bağlantıları ve ödeme yöntemleri.
 * Yalnızca web'de görünür; mobil uygulamada hiçbir şey çizmez.
 */
export function WebFooter() {
  if (Platform.OS !== 'web') return null;
  return (
    <View
      style={{
        marginTop: 24,
        paddingTop: 16,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
        {LEGAL_PAGES.map((p) => (
          <Text key={p.slug} {...link(`/${p.slug}`)} style={{ color: colors.brand, fontWeight: '600' }}>
            {p.linkLabel}
          </Text>
        ))}
      </View>
      <PaymentBadges />
      <Text style={[ui.muted, { fontSize: 12 }]}>
        © {new Date().getFullYear()} {COMPANY_INFO.brand} · {COMPANY_INFO.title} ({COMPANY_INFO.kind}) ·{' '}
        {COMPANY_INFO.address} · {COMPANY_INFO.taxOffice} VKN {COMPANY_INFO.taxNumber} · {COMPANY_INFO.phone} ·{' '}
        {COMPANY_INFO.email}
      </Text>
    </View>
  );
}

/**
 * Ana sayfanın üstünde (yalnızca web): ödeme kuruluşu incelemesinde kart logoları ve
 * güvenli ödeme bilgisi sayfa açılır açılmaz görünsün, aşağı kaydırmak gerekmesin.
 */
export function WebTrustBar() {
  if (Platform.OS !== 'web') return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
      }}
    >
      <Text style={[ui.muted, { fontSize: 12, fontWeight: '600' }]}>
        🔒 SSL ile güvenli alışveriş · Visa, MasterCard ve Troy ile online ödeme
      </Text>
      <Image
        source={IYZICO_BAND}
        accessibilityLabel="iyzico ile Öde, Mastercard, Visa, American Express, Troy"
        style={{ width: 322, height: 24, maxWidth: '100%' }}
        resizeMode="contain"
      />
    </View>
  );
}

/** Ödeme yöntemleri ve kart logoları alanı (iyzico'nun resmi logo bandı) */
export function PaymentBadges() {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[ui.muted, { fontSize: 12 }]}>
        Güvenli ödeme: kapıda nakit, kapıda kart ve iyzico ile online kart · SSL ile korunur
      </Text>
      <Image
        source={IYZICO_BAND}
        accessibilityLabel="iyzico ile Öde, Mastercard, Visa, American Express, Troy"
        style={{ width: 322, height: 24, maxWidth: '100%' }}
        resizeMode="contain"
      />
    </View>
  );
}

/** Sepet onayında: sipariş vererek sözleşmeleri kabul ettiğini söyler (web'de bağlantılı) */
export function CheckoutLegalNotice() {
  const a = (slug: string, label: string) =>
    Platform.OS === 'web' ? (
      <Text {...link(`/${slug}`)} style={{ color: colors.brand, fontWeight: '600' }}>
        {label}
      </Text>
    ) : (
      <Text style={{ fontWeight: '600' }}>{label}</Text>
    );
  return (
    <Text style={[ui.muted, { fontSize: 12 }]}>
      Siparişi onaylayarak {a('mesafeli-satis-sozlesmesi', 'Mesafeli Satış Sözleşmesi')}’ni,{' '}
      {a('iptal-ve-iade', 'Teslimat ve İade Şartları')}’nı,{' '}
      {a('gizlilik-sozlesmesi', 'Gizlilik Sözleşmesi')}’ni ve{' '}
      {a('kvkk-aydinlatma-metni', 'KVKK Aydınlatma Metni')}’ni okuduğunu kabul edersin.
    </Text>
  );
}
