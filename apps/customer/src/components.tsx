import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, Switch, View } from 'react-native';
import { Text } from './Text';
import { useLayout } from './layout';
import { colors, shadow, ui } from './theme';

export function Header({ title, onBack }: { title: string; onBack?: () => void }) {
  // Geniş web ekranında başlık, sayfa içeriğiyle aynı hizada durur
  const { pad } = useLayout();
  return (
    <View style={[ui.header, { paddingHorizontal: pad }]}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          hitSlop={12}
          accessibilityLabel="Geri"
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: colors.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={[ui.back, { paddingRight: 0, marginTop: -3 }]}>‹</Text>
        </Pressable>
      ) : null}
      <Text style={[ui.h2, { flex: 1, fontSize: 18 }]} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

/** Bölüm başlığı (BÜYÜK HARF, gri) */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={[ui.sectionLabel, { marginTop: 8, marginLeft: 4 }]}>{children}</Text>;
}

/** Simge kutusu: yuvarlak köşeli, marka renginin açık tonunda */
export function IconBadge({ icon, tone = 'brand', size = 40 }: { icon: string; tone?: 'brand' | 'danger' | 'success'; size?: number }) {
  const bg = tone === 'danger' ? colors.dangerSoft : tone === 'success' ? colors.successSoft : colors.brandSoft;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: size * 0.48 }}>{icon}</Text>
    </View>
  );
}

/** Menü kartı: içinde ayırıcı çizgili satırlar */
export function MenuGroup({ children }: { children: ReactNode }) {
  return (
    <View style={[ui.card, { padding: 0, overflow: 'hidden' }, shadow(1)]}>{children}</View>
  );
}

/** Menü satırı: simge, başlık, açıklama, sağda ok ya da değer */
export function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
  danger,
  last,
}: {
  icon: string;
  title: string;
  subtitle?: string | null;
  onPress?: () => void;
  right?: ReactNode;
  danger?: boolean;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 12,
        backgroundColor: pressed ? colors.brandSoft : 'transparent',
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.border,
      })}
    >
      <IconBadge icon={icon} tone={danger ? 'danger' : 'brand'} size={38} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ fontWeight: '700', fontSize: 15, color: danger ? colors.danger : colors.text }}>{title}</Text>
        {subtitle ? (
          <Text style={[ui.muted, { fontSize: 13 }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Text style={{ fontSize: 22, color: colors.muted }}>›</Text> : null)}
    </Pressable>
  );
}

/** Açma/kapama anahtarı (marka renginde) */
export function Toggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      trackColor={{ false: colors.border, true: colors.brand }}
      thumbColor="#ffffff"
      ios_backgroundColor={colors.border}
      // react-native-web: açıkken düğme rengi
      {...({ activeThumbColor: '#ffffff' } as object)}
    />
  );
}

/** Kısa bilgi kutusu (başarılı / hata) */
export function Notice({ text, tone = 'success' }: { text: string; tone?: 'success' | 'danger' }) {
  return (
    <Text
      style={{
        backgroundColor: tone === 'success' ? colors.successSoft : colors.dangerSoft,
        color: tone === 'success' ? colors.success : colors.danger,
        fontWeight: '600',
        borderRadius: 12,
        padding: 12,
        overflow: 'hidden',
      }}
    >
      {text}
    </Text>
  );
}

export function Button({
  label,
  onPress,
  disabled,
  loading,
  right,
  gold,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  right?: ReactNode;
  /** Ana eylem (sepete ekle, sipariş ver): altın buton */
  gold?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        ui.button,
        gold && ui.buttonGold,
        (disabled || loading) && ui.buttonDisabled,
        right ? { flexDirection: 'row', justifyContent: 'space-between' } : null,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={gold ? colors.onGold : colors.onBrand} />
      ) : (
        <Text style={gold ? ui.buttonGoldText : ui.buttonText}>{label}</Text>
      )}
      {right && !loading ? right : null}
    </Pressable>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      {children}
    </View>
  );
}

export function Loading() {
  return (
    <Centered>
      <ActivityIndicator color={colors.brand} size="large" />
    </Centered>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Centered>
      <Text style={[ui.error, { textAlign: 'center' }]}>{message}</Text>
      <Button label="Tekrar dene" onPress={onRetry} />
    </Centered>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? colors.brand : colors.border,
        backgroundColor: active ? colors.brandSoft : colors.card,
      }}
    >
      <Text style={{ color: active ? colors.brand : colors.text, fontWeight: active ? '700' : '600' }}>{label}</Text>
    </Pressable>
  );
}

export function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={{ paddingVertical: 8, alignItems: 'center' }}>
      <Text style={{ color: colors.brand, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

export function SecondaryButton({
  label,
  onPress,
  danger,
  loading,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  loading?: boolean;
}) {
  const color = danger ? colors.danger : colors.brand;
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={[
        ui.button,
        { backgroundColor: colors.card, borderWidth: 1, borderColor: color },
        loading && ui.buttonDisabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text style={[ui.buttonText, { color }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export type Tab = 'home' | 'deals' | 'orders' | 'points' | 'account';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'home', label: 'Keşfet', icon: '🍽' },
  { key: 'deals', label: 'Fırsatlar', icon: '🎁' },
  { key: 'orders', label: 'Siparişlerim', icon: '🧾' },
  { key: 'points', label: 'Puanlarım', icon: '⭐' },
  { key: 'account', label: 'Hesabım', icon: '👤' },
];

export function TabBar({
  tab,
  onChange,
  badge,
}: {
  tab: Tab;
  onChange: (t: Tab) => void;
  /** Siparişlerim sekmesindeki süren sipariş sayısı */
  badge?: number;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: colors.card,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingTop: 6,
        paddingBottom: 4,
      }}
    >
      {TABS.map((t) => {
        const active = t.key === tab;
        return (
          <Pressable
            key={t.key}
            onPress={() => onChange(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 2, gap: 3 }}
          >
            <View
              style={{
                paddingHorizontal: 16,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: active ? colors.brandSoft : 'transparent',
              }}
            >
              <Text style={{ fontSize: 19, opacity: active ? 1 : 0.55 }}>{t.icon}</Text>
              {t.key === 'orders' && badge ? (
                <View
                  style={{
                    position: 'absolute',
                    top: -2,
                    right: 6,
                    minWidth: 17,
                    height: 17,
                    borderRadius: 9,
                    backgroundColor: colors.brand,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 4,
                  }}
                >
                  <Text style={{ color: colors.onBrand, fontSize: 10, fontWeight: '800' }}>{badge}</Text>
                </View>
              ) : null}
            </View>
            <Text
              style={{
                fontSize: 11,
                fontWeight: active ? '800' : '500',
                color: active ? colors.brand : colors.muted,
              }}
            >
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const LOGO = require('../assets/logo.png');

/**
 * Web sitesinde geniş ekranda (bilgisayar) alttaki sekme çubuğunun yerine
 * üstte duran menü: solda logo, sağda sekmeler.
 */
export function TopNav({
  tab,
  onChange,
  badge,
  active = true,
}: {
  tab: Tab;
  onChange: (t: Tab) => void;
  badge?: number;
  /** Sekmenin üstünde bir ekran (restoran, sepet...) açıkken hiçbir sekme seçili görünmez */
  active?: boolean;
}) {
  const { pad } = useLayout();
  return (
    <View
      accessibilityRole="header"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        backgroundColor: colors.header,
        paddingHorizontal: pad,
        paddingVertical: 10,
      }}
    >
      <Pressable onPress={() => onChange('home')} accessibilityLabel="ÜFF ana sayfa" style={{ marginRight: 'auto' }}>
        <Image source={LOGO} style={{ width: 66, height: 44, tintColor: '#ffffff' }} resizeMode="contain" />
      </Pressable>
      {TABS.map((t) => {
        const selected = active && t.key === tab;
        return (
          <Pressable
            key={t.key}
            onPress={() => onChange(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={(state) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
              paddingHorizontal: 14,
              paddingVertical: 9,
              borderRadius: 999,
              backgroundColor: selected
                ? colors.gold
                : (state as { hovered?: boolean }).hovered // react-native-web: fare üstündeyken
                  ? 'rgba(255,255,255,0.12)'
                  : 'transparent',
            })}
          >
            <Text style={{ fontSize: 16 }}>{t.icon}</Text>
            <Text style={{ fontWeight: '700', fontSize: 15, color: selected ? colors.onGold : colors.onBrand }}>
              {t.label}
            </Text>
            {t.key === 'orders' && badge ? (
              <View
                style={{
                  minWidth: 18,
                  height: 18,
                  borderRadius: 9,
                  backgroundColor: selected ? colors.brand : colors.gold,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 4,
                }}
              >
                <Text style={{ color: selected ? colors.onBrand : colors.onGold, fontSize: 11, fontWeight: '800' }}>
                  {badge}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** 1-5 yıldız: onChange verilirse seçilebilir */
export function Stars({
  value,
  onChange,
  size = 16,
}: {
  value: number;
  onChange?: (v: number) => void;
  size?: number;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: onChange ? 6 : 1 }}>
      {[1, 2, 3, 4, 5].map((i) => {
        const star = (
          <Text style={{ fontSize: size, color: i <= Math.round(value) ? colors.star : colors.border }}>
            ★
          </Text>
        );
        return onChange ? (
          <Pressable
            key={i}
            onPress={() => onChange(i)}
            hitSlop={6}
            accessibilityLabel={`${i} yıldız`}
          >
            {star}
          </Pressable>
        ) : (
          <View key={i}>{star}</View>
        );
      })}
    </View>
  );
}

/** Saniyede bir güncellenen zaman (geri sayımlar için) */
export function useTicker(active = true, intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [active, intervalMs]);
  return now;
}
