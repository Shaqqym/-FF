import AsyncStorage from '@react-native-async-storage/async-storage';

/** Bir sonraki siparişte formu tekrar doldurmamak için müşteri bilgileri. */
export interface SavedCustomer {
  name: string;
  phone: string;
  address: string;
}

const CUSTOMER_KEY = 'uff:customer';
const LAST_ORDER_KEY = 'uff:lastOrderId';

export async function loadCustomer(): Promise<SavedCustomer | null> {
  const raw = await AsyncStorage.getItem(CUSTOMER_KEY).catch(() => null);
  return raw ? (JSON.parse(raw) as SavedCustomer) : null;
}

export function saveCustomer(c: SavedCustomer) {
  return AsyncStorage.setItem(CUSTOMER_KEY, JSON.stringify(c)).catch(() => undefined);
}

export function loadLastOrderId() {
  return AsyncStorage.getItem(LAST_ORDER_KEY).catch(() => null);
}

export function saveLastOrderId(id: string) {
  return AsyncStorage.setItem(LAST_ORDER_KEY, id).catch(() => undefined);
}
