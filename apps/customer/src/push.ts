import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import type { PushData } from '@uff/shared';
import { api } from './api';
import { loadPushToken, savePushToken } from './storage';

// Uygulama açıkken gelen bildirim de üstte görünsün
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Bildirim izni ister ve Expo push token'ını sunucuya kaydeder (girişli
 * müşteri). Web'de ve izin verilmezse sessizce geçer.
 */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'ÜFF bildirimleri',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#7A1C2C',
      });
    }
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return;
    const projectId =
      (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ??
      Constants.easConfig?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api.registerPush(data, Platform.OS);
    await savePushToken(data);
  } catch {
    // Expo Go / Firebase ayarı yoksa bildirim olmadan devam
  }
}

/** Ayarlar'dan bildirimler kapatılınca: bu cihazın token'ı sunucudan silinir */
export async function unregisterPush(): Promise<void> {
  const token = await loadPushToken();
  if (!token) return;
  await api.unregisterPush(token).catch(() => undefined);
  await savePushToken(null);
}

/** Bildirime dokununca ilgili ekranı açar */
export function useNotificationTaps(onOpen: (data: PushData) => void) {
  const handler = useRef(onOpen);
  handler.current = onOpen;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const handle = (r: Notifications.NotificationResponse | null) => {
      const data = r?.notification.request.content.data as PushData | undefined;
      if (data?.type) handler.current(data);
    };
    // Uygulama bildirimle açıldıysa
    void Notifications.getLastNotificationResponseAsync().then(handle).catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, []);
}
