import { Platform, StyleSheet } from 'react-native';

export type ThemeMode = 'light' | 'dark';

/** ÜFF marka renkleri: bordo (#7A1C2C) ana renk */
const palettes = {
  light: {
    brand: '#7a1c2c',
    brandDark: '#5e1421',
    brandSoft: '#f8ebed',
    /** Bordo üst bant (ana sayfa başlığı) */
    header: '#7a1c2c',
    onBrand: '#ffffff',
    onBrandMuted: '#f3d9dd',
    text: '#16120f',
    muted: '#6f6965',
    border: '#ebe5e2',
    bg: '#f6f3f1',
    card: '#ffffff',
    input: '#ffffff',
    danger: '#d92d20',
    dangerSoft: '#fdecea',
    success: '#12b76a',
    successSoft: '#e7f8ef',
    warning: '#f79009',
    warningText: '#b54708',
    star: '#f79009',
    shadow: '#2b0a10',
  },
  dark: {
    brand: '#c8465c',
    brandDark: '#b8435a',
    brandSoft: '#36191f',
    header: '#5a1420',
    onBrand: '#ffffff',
    onBrandMuted: '#f0cbd2',
    text: '#f3efed',
    muted: '#a8a19d',
    border: '#2f2a28',
    bg: '#110e0d',
    card: '#1c1817',
    input: '#231e1d',
    danger: '#f97066',
    dangerSoft: '#3a1a17',
    success: '#2fb36f',
    successSoft: '#143323',
    warning: '#fdb022',
    warningText: '#fdb022',
    star: '#fdb022',
    shadow: '#000000',
  },
};

export type Palette = typeof palettes.light;

/**
 * Geçerli renkler. Tema değişince yerinde güncellenir (applyTheme); ekranlar
 * renkleri her çizimde buradan okuduğu için yeniden çizilince yeni tema gelir.
 */
export const colors: Palette = { ...palettes.light };
export let themeMode: ThemeMode = 'light';

/** Kartların hafif gölgesi (Android: elevation) */
export function shadow(level: 1 | 2 = 1) {
  return Platform.select({
    android: { elevation: level === 1 ? 2 : 6 },
    default: {
      shadowColor: colors.shadow,
      shadowOpacity: themeMode === 'dark' ? 0.4 : level === 1 ? 0.06 : 0.14,
      shadowRadius: level === 1 ? 8 : 16,
      shadowOffset: { width: 0, height: level === 1 ? 2 : 6 },
    },
  });
}

function makeUi() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    card: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    title: { fontSize: 24, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
    h2: { fontSize: 17, fontWeight: '700', color: colors.text },
    text: { color: colors.text },
    muted: { color: colors.muted },
    error: { color: colors.danger },
    button: {
      backgroundColor: colors.brand,
      borderRadius: 14,
      paddingVertical: 15,
      paddingHorizontal: 18,
      alignItems: 'center',
    },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: colors.onBrand, fontWeight: '700', fontSize: 16 },
    input: {
      backgroundColor: colors.input,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
      color: colors.text,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    back: { fontSize: 28, color: colors.brand, paddingRight: 4, lineHeight: 30 },
    sectionLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.muted,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
    },
  });
}

export const ui = { ...makeUi() };

/** Açık / koyu temaya geçer (renkler ve ortak stiller yerinde güncellenir) */
export function applyTheme(mode: ThemeMode) {
  if (mode === themeMode) return;
  themeMode = mode;
  Object.assign(colors, palettes[mode]);
  Object.assign(ui, makeUi());
}
