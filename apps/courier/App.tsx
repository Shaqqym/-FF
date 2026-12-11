import { StatusBar } from 'expo-status-bar';
import { Image, StyleSheet, Text, View } from 'react-native';
import { ORDER_STATUS_LABELS_TR } from '@uff/shared';

export default function App() {
  return (
    <View style={styles.container}>
      <Image source={require('./assets/logo.png')} style={styles.logoImage} resizeMode="contain" accessibilityLabel="ÜFF" />
      <Text style={styles.logo}>Kurye</Text>
      <Text style={styles.muted}>Restoranının sana atadığı teslimatlar burada görünecek.</Text>
      <Text style={styles.muted}>
        Durum: {ORDER_STATUS_LABELS_TR.ON_THE_WAY} → {ORDER_STATUS_LABELS_TR.DELIVERED}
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
  logoImage: { width: 148, height: 100 },
  logo: { fontSize: 36, fontWeight: '800', color: '#7a1c2c' },
  muted: { color: '#6b6b6b', textAlign: 'center' },
});
