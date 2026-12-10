import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { colors, ui } from './theme';

export function Header({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <View style={ui.header}>
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={12} accessibilityLabel="Geri">
          <Text style={ui.back}>‹</Text>
        </Pressable>
      ) : null}
      <Text style={[ui.h2, { flex: 1 }]} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  disabled,
  loading,
  right,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  right?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        ui.button,
        (disabled || loading) && ui.buttonDisabled,
        right ? { flexDirection: 'row', justifyContent: 'space-between' } : null,
      ]}
    >
      {loading ? <ActivityIndicator color="#fff" /> : <Text style={ui.buttonText}>{label}</Text>}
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
      <Text style={{ color: active ? colors.brand : colors.text, fontWeight: '600' }}>{label}</Text>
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

export type Tab = 'home' | 'deals' | 'orders' | 'wallet' | 'account';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'home', label: 'Keşfet', icon: '🍽' },
  { key: 'deals', label: 'Fırsatlar', icon: '🎁' },
  { key: 'orders', label: 'Siparişlerim', icon: '🧾' },
  { key: 'wallet', label: 'Cüzdan', icon: '👛' },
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
            style={{ flex: 1, alignItems: 'center', paddingVertical: 8, gap: 2 }}
          >
            <Text style={{ fontSize: 20, opacity: active ? 1 : 0.5 }}>{t.icon}</Text>
            <Text
              style={{
                fontSize: 11,
                fontWeight: active ? '700' : '500',
                color: active ? colors.brand : colors.muted,
              }}
            >
              {t.label}
              {t.key === 'orders' && badge ? ` (${badge})` : ''}
            </Text>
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
          <Text style={{ fontSize: size, color: i <= Math.round(value) ? '#f79009' : '#d6d3d1' }}>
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
