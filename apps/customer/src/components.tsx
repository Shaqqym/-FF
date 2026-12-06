import type { ReactNode } from 'react';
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
