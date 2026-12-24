import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ACTIVE_ORDER_STATUSES, KVKK_VERSION, type OrderDto, type RestaurantSummary } from '@uff/shared';
import { api } from './src/api';
import { AreaProvider } from './src/area';
import { KvkkGate } from './src/screens/Kvkk';
import { useCart } from './src/cart';
import { Loading, TabBar, TopNav, type Tab } from './src/components';
import { Column, useLayout } from './src/layout';
import { AccountScreen } from './src/screens/AccountScreen';
import { DealsScreen } from './src/screens/DealsScreen';
import { PointsScreen } from './src/screens/PointsScreen';
import { CartScreen, PaymentScreen, type CheckoutDraft } from './src/screens/CheckoutScreen';
import { HelpCenterScreen } from './src/screens/HelpCenterScreen';
import { registerForPush, useNotificationTaps } from './src/push';
import { PrefsProvider, usePrefs } from './src/prefs';
import { AccountSectionScreen, type AccountSection } from './src/screens/AccountSections';
import { OrdersScreen } from './src/screens/OrdersScreen';
import { OrderTrackingScreen } from './src/screens/OrderTrackingScreen';
import { RestaurantListScreen } from './src/screens/RestaurantListScreen';
import { RestaurantScreen } from './src/screens/RestaurantScreen';
import { SessionProvider, useSession } from './src/session';
import { loadLastOrderId, saveLastOrderId } from './src/storage';
import { colors } from './src/theme';

/** Sekmelerin üstüne açılan ekranlar */
type Route =
  | { name: 'restaurant'; restaurant: RestaurantSummary }
  | { name: 'checkout' }
  | { name: 'payment'; draft: CheckoutDraft }
  | { name: 'help'; orderId?: string }
  | { name: 'account'; section: AccountSection }
  | { name: 'order'; orderId: string };

export default function App() {
  return (
    <SafeAreaProvider>
      <PrefsProvider>
        <Root />
      </PrefsProvider>
    </SafeAreaProvider>
  );
}

/** Tema değişince (usePrefs) bütün ağaç yeni renklerle yeniden çizilir */
function Root() {
  const prefs = usePrefs();
  if (!prefs.ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <SessionProvider>
      <AreaProvider>
        {/* Üst boşluğu (durum çubuğu) Main çizer: ana sayfada bordo olur */}
        <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
          {/* Web'de ekranın tamamını kullanır; düzeni her ekran kendi genişliğine göre kurar (src/layout) */}
          <Main />
        </SafeAreaView>
      </AreaProvider>
    </SessionProvider>
  );
}

function Main() {
  const cart = useCart();
  const session = useSession();
  const prefs = usePrefs();
  const insets = useSafeAreaInsets();
  // Bilgisayarda (geniş web ekranı) sekmeler üstte menü çubuğunda durur
  const { wide } = useLayout();
  const [tab, setTab] = useState<Tab>('home');
  // Basit ekran yığını; uygulama büyüdükçe expo-router'a geçilebilir.
  const [stack, setStack] = useState<Route[]>([]);
  const route = stack[stack.length - 1];

  const push = (r: Route) => setStack((s) => [...s, r]);
  const back = () => setStack((s) => s.slice(0, -1));

  // Siparişlerim: girişli müşterinin siparişleri; girişsizse cihazdaki son sipariş
  const [orders, setOrders] = useState<OrderDto[] | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const customerId = session.customer?.id;
  const reloadOrders = useCallback(() => {
    setOrdersLoading(true);
    setOrdersError(null);
    const load = customerId
      ? api.myOrders()
      : loadLastOrderId().then((id) =>
          id
            ? api
                .order(id)
                .then((o) => [o])
                .catch(() => [])
            : [],
        );
    load
      .then(setOrders)
      .catch((e: Error) => setOrdersError(e.message))
      .finally(() => setOrdersLoading(false));
  }, [customerId]);

  useEffect(() => {
    if (!session.ready) return;
    setOrders(null);
    reloadOrders();
  }, [session.ready, reloadOrders]);

  // Girişli müşteri bildirim alsın (sipariş yolda/teslim, sürpriz paketler).
  // Ayarlar'dan kapatılırsa kaydedilmez (kapatınca token sunucudan silinir).
  useEffect(() => {
    if (customerId && prefs.notifications) void registerForPush();
  }, [customerId, prefs.notifications]);

  // Bildirime dokununca ilgili ekran açılır
  useNotificationTaps((data) => {
    if (data.type === 'order') setStack([{ name: 'order', orderId: data.orderId }]);
    else if (data.type === 'support') setStack([{ name: 'help' }]);
    else if (data.type === 'wallet') {
      // Puan bildirimi (davet ödülü, kampanya iadesi): Puanlarım sekmesi
      setStack([]);
      setTab('points');
    }
    else if (data.type === 'package')
      void api
        .restaurant(data.restaurantId)
        .then(({ categories: _c, campaigns: _k, surprisePackages: _p, ...summary }) =>
          setStack([{ name: 'restaurant', restaurant: summary }]),
        )
        .catch(() => setTab('deals'));
  });

  // Sekmeye dönünce tazele (ör. siparişin durumu değişmiş olabilir)
  useEffect(() => {
    if (session.ready && !route && (tab === 'orders' || tab === 'home')) reloadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, route?.name]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length) {
        back();
        return true;
      }
      if (tab !== 'home') {
        setTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, tab]);

  /** Eski siparişteki ürünleri güncel fiyatlarla sepete koyup sepete gider */
  async function reorder(order: OrderDto) {
    const detail = await api.restaurant(order.restaurant.id);
    if (!detail.isOpen) throw new Error(`${detail.name} şu an kapalı, sipariş alınmıyor.`);
    const items = new Map(detail.categories.flatMap((c) => c.items).map((i) => [i.id, i]));
    // Sürpriz paketler tekrarlanmaz, yalnızca menü ürünleri
    const available = order.items.filter((i) => i.menuItemId && items.get(i.menuItemId)?.available);
    if (!available.length) throw new Error('Bu siparişteki ürünler artık menüde yok.');
    const { categories: _c, campaigns: _k, surprisePackages: _p, ...summary } = detail;
    cart.clear();
    for (const line of available) cart.add(summary, items.get(line.menuItemId!)!, line.quantity);
    setStack([{ name: 'restaurant', restaurant: summary }, { name: 'checkout' }]);
  }

  /** Durum çubuğu alanı: ana sayfanın bordo başlığıyla birleşir */
  const frame = (content: React.ReactNode, brandTop = false) => (
    <View style={{ flex: 1 }}>
      <View style={{ height: insets.top, backgroundColor: brandTop ? colors.header : colors.card }} />
      {wide ? (
        <TopNav
          tab={tab}
          active={!route}
          badge={activeOrders.length}
          onChange={(t) => {
            setStack([]);
            setTab(t);
          }}
        />
      ) : null}
      {content}
      <StatusBar style={brandTop || prefs.mode === 'dark' ? 'light' : 'dark'} />
    </View>
  );

  const activeOrders = (orders ?? []).filter((o) => ACTIVE_ORDER_STATUSES.includes(o.status));

  if (!session.ready) return frame(<Loading />);
  // Güncel KVKK metnini onaylamamış girişli müşteri önce onaylar
  if (session.customer && session.customer.kvkkVersion !== KVKK_VERSION) return frame(<KvkkGate />);

  if (route) {
    return frame(
      route.name === 'restaurant' ? (
        <RestaurantScreen
          restaurant={route.restaurant}
          cart={cart}
          onBack={back}
          onCheckout={() => push({ name: 'checkout' })}
          onOpenReferral={() =>
            session.customer ? push({ name: 'account', section: 'referral' }) : setTab('account')
          }
        />
      ) : (
        // Sepet, ödeme, hesap ve sipariş ekranları bilgisayarda okunur genişlikte, ortada
        <Column>
          {route.name === 'checkout' ? (
            <CartScreen cart={cart} onBack={back} onContinue={(draft) => push({ name: 'payment', draft })} />
          ) : route.name === 'payment' ? (
            <PaymentScreen
              cart={cart}
              draft={route.draft}
              onBack={back}
              onPlaced={(order) => {
                cart.clear();
                void saveLastOrderId(order.id);
                setOrders((list) => [order, ...(list ?? []).filter((o) => o.id !== order.id)]);
                // Sipariş verildikten sonra geri tuşu Siparişlerim'e dönsün
                setTab('orders');
                setStack([{ name: 'order', orderId: order.id }]);
              }}
            />
          ) : route.name === 'help' ? (
            <HelpCenterScreen onBack={back} orders={orders ?? []} orderId={route.orderId} />
          ) : route.name === 'account' ? (
            <AccountSectionScreen section={route.section} onBack={back} />
          ) : (
            <OrderTrackingScreen
              orderId={route.orderId}
              onBack={back}
              onReorder={reorder}
              onChanged={reloadOrders}
              onHelp={(orderId) => push({ name: 'help', orderId })}
            />
          )}
        </Column>
      ),
    );
  }

  return frame(
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {tab === 'home' ? (
          <RestaurantListScreen
            onOpen={(restaurant) => push({ name: 'restaurant', restaurant })}
            activeOrders={activeOrders}
            onOpenOrder={(orderId) => push({ name: 'order', orderId })}
            cartCount={cart.count}
            cartRestaurant={cart.restaurant}
            onOpenCart={() =>
              cart.restaurant &&
              setStack([{ name: 'restaurant', restaurant: cart.restaurant }, { name: 'checkout' }])
            }
            onOpenDeals={() => setTab('deals')}
            onOpenReferral={() =>
              session.customer ? push({ name: 'account', section: 'referral' }) : setTab('account')
            }
          />
        ) : (
          <Column>
            {tab === 'deals' ? (
              <DealsScreen
                cart={cart}
                onOpenRestaurant={(restaurant) => push({ name: 'restaurant', restaurant })}
              />
            ) : tab === 'points' ? (
              <PointsScreen />
            ) : tab === 'orders' ? (
              <OrdersScreen
                orders={orders}
                loading={ordersLoading}
                error={ordersError}
                reload={reloadOrders}
                onOpen={(orderId) => push({ name: 'order', orderId })}
              />
            ) : (
              <AccountScreen
                onHelp={() => push({ name: 'help' })}
                onOpen={(section) => push({ name: 'account', section })}
              />
            )}
          </Column>
        )}
      </View>
      {wide ? null : <TabBar tab={tab} onChange={setTab} badge={activeOrders.length} />}
    </View>,
    tab === 'home' || (tab === 'account' && !!session.customer),
  );
}
