import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

/**
 * Müşteri web sitesinin adresi (gizlilik politikası, destek, hesap silme
 * sayfaları). Mobil derlemede EXPO_PUBLIC_SITE_URL ile verilir (eas.json);
 * web sürümünde sitenin kendisi kullanılır.
 */
const envUrl = (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
export const SITE_URL = /^https?:\/\/[^/]+\.[^/]+/.test(envUrl) ? envUrl : '';

/** Site sayfaları açılabiliyor mu (web'de her zaman) */
export const hasSitePages = Platform.OS === 'web' || !!SITE_URL;

export function openSitePage(slug: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.open(`/${slug}`, '_blank');
    return;
  }
  if (SITE_URL) void WebBrowser.openBrowserAsync(`${SITE_URL}/${slug}`);
}
