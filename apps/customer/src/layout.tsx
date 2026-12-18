import { createContext, useContext, type ReactNode } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';

/**
 * Web sitesinin ekran genişliğine uyumu (bilgisayar / tablet / telefon).
 * Telefon uygulamasında (iOS/Android) her şey eskisi gibi kalır: tek sütun, alt sekme çubuğu.
 */
const isWeb = Platform.OS === 'web';

/** Geniş ekranda içeriğin en fazla genişliği (ör. restoran listesi, menü) */
export const PAGE_MAX = 1200;
/** Form ve liste ekranlarının (sepet, hesabım, siparişler) en fazla genişliği */
export const COLUMN_MAX = 760;
/** Bu genişlikten itibaren üst menü çubuğu ve çok sütunlu düzen (yalnızca web) */
export const WIDE_FROM = 900;

/** İçinde bulunulan alanın genişliği (tam sayfa ya da ortalanmış sütun) */
const AreaWidth = createContext<number | null>(null);

export function useLayout() {
  const window = useWindowDimensions();
  const area = useContext(AreaWidth) ?? window.width;
  const wide = isWeb && window.width >= WIDE_FROM;
  /** Izgara sütun sayısı (restoran kartları) */
  const columns = !isWeb ? 1 : area >= 1100 ? 3 : area >= 700 ? 2 : 1;
  /** Yan boşluk: içerik PAGE_MAX'tan genişse ortalansın diye büyür */
  const pad = isWeb ? Math.max(16, Math.round((area - PAGE_MAX) / 2)) : 16;
  return { wide, columns, pad, width: area };
}

/**
 * Geniş web ekranında içeriği ortalanmış, okunur genişlikte bir sütuna koyar
 * (sepet, ödeme, hesabım gibi form ekranları). Telefonda ve uygulamada etkisizdir.
 */
export function Column({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  if (!isWeb || width <= COLUMN_MAX) return <>{children}</>;
  return (
    <AreaWidth.Provider value={COLUMN_MAX}>
      <View style={{ flex: 1, width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center' }}>{children}</View>
    </AreaWidth.Provider>
  );
}

/** Diziyi n'li satırlara böler; son satır boş yerlerle (null) tamamlanır */
export function chunk<T>(items: T[], n: number): (T | null)[][] {
  const rows: (T | null)[][] = [];
  for (let i = 0; i < items.length; i += n) {
    const row: (T | null)[] = items.slice(i, i + n);
    while (row.length < n) row.push(null);
    rows.push(row);
  }
  return rows;
}
