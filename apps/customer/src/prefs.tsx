import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { applyTheme, type ThemeMode } from './theme';
import { DEFAULT_PREFS, loadPrefs, savePrefs, type AppPrefs } from './storage';

interface PrefsValue extends AppPrefs {
  ready: boolean;
  /** Şu an uygulanan tema */
  mode: ThemeMode;
  update: (patch: Partial<AppPrefs>) => void;
}

const PrefsContext = createContext<PrefsValue | null>(null);

/**
 * Cihaz ayarları (tema, bildirimler). Tema değişince renkler yerinde
 * güncellenir ve bütün ağaç yeniden çizilir.
 */
export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<AppPrefs>(DEFAULT_PREFS);
  const [ready, setReady] = useState(false);
  const system = useColorScheme() ?? Appearance.getColorScheme() ?? 'light';

  useEffect(() => {
    void loadPrefs().then((p) => {
      setPrefs(p);
      setReady(true);
    });
  }, []);

  const mode: ThemeMode = prefs.theme === 'system' ? (system === 'dark' ? 'dark' : 'light') : prefs.theme;
  // Çocuklar çizilmeden önce renkler güncel olsun
  applyTheme(mode);

  const value = useMemo<PrefsValue>(
    () => ({
      ...prefs,
      ready,
      mode,
      update: (patch) =>
        setPrefs((p) => {
          const next = { ...p, ...patch };
          void savePrefs(next);
          return next;
        }),
    }),
    [prefs, ready, mode],
  );
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs() {
  const v = useContext(PrefsContext);
  if (!v) throw new Error('PrefsProvider eksik');
  return v;
}
