import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { LAUNCH_CITY, PAYMENT_METHOD_LABELS_TR, formatTRY } from '@uff/shared';

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.logo}>ÜFF</Text>
      <Text style={styles.tagline}>{LAUNCH_CITY.name}'nın lezzetleri kapında</Text>
      <Text style={styles.muted}>Örnek tutar: {formatTRY(18950)}</Text>
      <Text style={styles.muted}>
        Ödeme: {Object.values(PAYMENT_METHOD_LABELS_TR).join(' · ')}
      </Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  logo: { fontSize: 48, fontWeight: '800', color: '#ff5a1f' },
  tagline: { fontSize: 18 },
  muted: { color: '#6b6b6b', textAlign: 'center' },
});
