import { Platform, View } from 'react-native';
import { Text } from './Text';
import { COMPANY_INFO, LEGAL_PAGES } from '@uff/shared';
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
        © {new Date().getFullYear()} {COMPANY_INFO.brand} · {COMPANY_INFO.title} · {COMPANY_INFO.address}
      </Text>
    </View>
  );
}

/** Ödeme yöntemleri ve kart logoları alanı */
export function PaymentBadges() {
  const badge = (label: string, bg: string, fg = '#fff') => (
    <Text
      key={label}
      style={{
        backgroundColor: bg,
        color: fg,
        fontWeight: '800',
        fontSize: 12,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 4,
        overflow: 'hidden',
      }}
    >
      {label}
    </Text>
  );
  return (
    <View style={{ gap: 6 }}>
      <Text style={[ui.muted, { fontSize: 12 }]}>
        Güvenli ödeme: kapıda nakit, kapıda kart ve iyzico ile online kart
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {badge('iyzico ile Öde', '#1E64FF')}
        {badge('VISA', '#1A1F71')}
        {badge('Mastercard', '#EB001B')}
        {badge('TROY', '#00A5A8')}
        {badge('American Express', '#2E77BC')}
      </View>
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
      {a('iptal-ve-iade', 'İptal ve İade Koşulları')}’nı ve{' '}
      {a('gizlilik-ve-kvkk', 'KVKK Aydınlatma Metni')}’ni okuduğunu kabul edersin.
    </Text>
  );
}
