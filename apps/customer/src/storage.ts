import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CustomerDto } from '@uff/shared';
import type { CartState } from './cart';

/** Bir sonraki siparişte formu tekrar doldurmamak için müşteri bilgileri. */
export interface SavedCustomer {
  name: string;
  phone: string;
  address: string;
}

export interface SavedSession {
  token: string;
  customer: CustomerDto;
}

const CUSTOMER_KEY = 'uff:customer';
const ADDRESSES_KEY = 'uff:addresses';
const LAST_ORDER_KEY = 'uff:lastOrderId';
const SESSION_KEY = 'uff:session';
const CART_KEY = 'uff:cart';

async function getJson<T>(key: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(key).catch(() => null);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function setJson(key: string, value: unknown) {
  return AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => undefined);
}

function remove(key: string) {
  return AsyncStorage.removeItem(key).catch(() => undefined);
}

export const loadCustomer = () => getJson<SavedCustomer>(CUSTOMER_KEY);
export const saveCustomer = (c: SavedCustomer) => setJson(CUSTOMER_KEY, c);

/** Son kullanılan adresler (en yenisi önce, en fazla 5) */
export async function loadAddresses(): Promise<string[]> {
  const list = await getJson<string[]>(ADDRESSES_KEY);
  if (list?.length) return list;
  // Eski sürümde tek adres saklanıyordu
  const c = await loadCustomer();
  return c?.address ? [c.address] : [];
}

export async function rememberAddress(address: string) {
  const list = await loadAddresses();
  const next = [address, ...list.filter((a) => a !== address)].slice(0, 5);
  await setJson(ADDRESSES_KEY, next);
  return next;
}

export async function forgetAddress(address: string) {
  const next = (await loadAddresses()).filter((a) => a !== address);
  await setJson(ADDRESSES_KEY, next);
  return next;
}

export const loadLastOrderId = () => AsyncStorage.getItem(LAST_ORDER_KEY).catch(() => null);
export const saveLastOrderId = (id: string) =>
  AsyncStorage.setItem(LAST_ORDER_KEY, id).catch(() => undefined);

export const loadSession = () => getJson<SavedSession>(SESSION_KEY);
export const saveSession = (s: SavedSession | null) =>
  s ? setJson(SESSION_KEY, s) : remove(SESSION_KEY);

export const loadCart = () => getJson<CartState>(CART_KEY);
export const saveCart = (c: CartState) => (c.lines.length ? setJson(CART_KEY, c) : remove(CART_KEY));

const AREA_KEY = 'uff:deliveryArea';
/** Müşterinin seçtiği teslimat mahallesi */
export const loadArea = () => AsyncStorage.getItem(AREA_KEY).catch(() => null);
export const saveArea = (area: string) => AsyncStorage.setItem(AREA_KEY, area).catch(() => undefined);

/** Ayarlar: tema ve bildirimler (cihazda) */
export interface AppPrefs {
  theme: 'light' | 'dark' | 'system';
  /** Uygulama ilk yüklendiğinde açık */
  notifications: boolean;
}
export const DEFAULT_PREFS: AppPrefs = { theme: 'light', notifications: true };
const PREFS_KEY = 'uff:prefs';
export const loadPrefs = async (): Promise<AppPrefs> => ({
  ...DEFAULT_PREFS,
  ...((await getJson<Partial<AppPrefs>>(PREFS_KEY)) ?? {}),
});
export const savePrefs = (p: AppPrefs) => setJson(PREFS_KEY, p);

const PUSH_TOKEN_KEY = 'uff:pushToken';
/** Sunucuya kaydedilen son push token'ı (bildirimler kapatılınca silmek için) */
export const loadPushToken = () => AsyncStorage.getItem(PUSH_TOKEN_KEY).catch(() => null);
export const savePushToken = (t: string | null) =>
  t ? AsyncStorage.setItem(PUSH_TOKEN_KEY, t).catch(() => undefined) : remove(PUSH_TOKEN_KEY);
