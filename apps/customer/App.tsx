import { useEffect, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { RestaurantSummary } from '@uff/shared';
import { useCart } from './src/cart';
import { CheckoutScreen } from './src/screens/CheckoutScreen';
import { OrderTrackingScreen } from './src/screens/OrderTrackingScreen';
import { RestaurantListScreen } from './src/screens/RestaurantListScreen';
import { RestaurantScreen } from './src/screens/RestaurantScreen';
import { loadLastOrderId, saveLastOrderId } from './src/storage';
import { colors } from './src/theme';

type Route =
  | { name: 'home' }
  | { name: 'restaurant'; restaurant: RestaurantSummary }
  | { name: 'checkout' }
  | { name: 'order'; orderId: string };

export default function App() {
  const cart = useCart();
  // Basit ekran yığını; uygulama büyüdükçe expo-router'a geçilebilir.
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const route = stack[stack.length - 1]!;

  const push = (r: Route) => setStack((s) => [...s, r]);
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));

  useEffect(() => {
    void loadLastOrderId().then(setLastOrderId);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length <= 1) return false;
      back();
      return true;
    });
    return () => sub.remove();
  }, [stack.length]);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        {route.name === 'home' ? (
          <RestaurantListScreen
            onOpen={(restaurant) => push({ name: 'restaurant', restaurant })}
            activeOrderId={lastOrderId}
            onOpenOrder={(orderId) => push({ name: 'order', orderId })}
          />
        ) : route.name === 'restaurant' ? (
          <RestaurantScreen
            restaurant={route.restaurant}
            cart={cart}
            onBack={back}
            onCheckout={() => push({ name: 'checkout' })}
          />
        ) : route.name === 'checkout' ? (
          <CheckoutScreen
            cart={cart}
            onBack={back}
            onPlaced={(order) => {
              cart.clear();
              setLastOrderId(order.id);
              void saveLastOrderId(order.id);
              // Sipariş verildikten sonra geri tuşu ana sayfaya dönsün
              setStack([{ name: 'home' }, { name: 'order', orderId: order.id }]);
            }}
          />
        ) : (
          <OrderTrackingScreen orderId={route.orderId} onBack={back} />
        )}
        <StatusBar style="dark" />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
