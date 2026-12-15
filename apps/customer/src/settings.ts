import { useEffect, useState } from 'react';
import { DEFAULT_PACKAGE_MAX_PRICES, type PlatformSettingsDto } from '@uff/shared';
import { api } from './api';

const fallback: PlatformSettingsDto = {
  freeDelivery: false,
  packageMaxPrices: DEFAULT_PACKAGE_MAX_PRICES,
};

let cache: { value: PlatformSettingsDto; at: number } | null = null;

/** Platform ayarları (ücretsiz teslimat kampanyası vb.); 1 dk önbellekli */
export function usePlatformSettings(): PlatformSettingsDto {
  const [value, setValue] = useState(cache?.value ?? fallback);
  useEffect(() => {
    if (cache && Date.now() - cache.at < 60_000) return;
    api
      .settings()
      .then((s) => {
        cache = { value: s, at: Date.now() };
        setValue(s);
      })
      .catch(() => undefined);
  }, []);
  return value;
}
