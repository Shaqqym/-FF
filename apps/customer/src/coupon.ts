import { useEffect, useState } from 'react';
import { sortPlatformCampaigns, type PlatformCampaignDto } from '@uff/shared';
import { api } from './api';
import { useSession } from './session';

/**
 * Restoran kapağında "Kuponu kullan"a dokunulan kupon kodu: sepet açılınca
 * kendiliğinden uygulanır (uygulama açıkken bellekte tutulur).
 */
let pendingCoupon: string | null = null;
export const setPendingCoupon = (code: string | null) => {
  pendingCoupon = code;
};
export const takePendingCoupon = () => {
  const c = pendingCoupon;
  pendingCoupon = null;
  return c;
};
export const peekPendingCoupon = () => pendingCoupon;

/**
 * Müşterinin yararlanabileceği ÜFF kampanyaları ve açık kuponlar (restoran
 * verilirse ona uygun olanlar). Girişte/çıkışta yenilenir; hata olursa boş.
 */
export function usePlatformCampaigns(restaurantId?: string) {
  const customerId = useSession().customer?.id ?? null;
  const blocked = !!useSession().customer?.campaignsBlocked;
  const [list, setList] = useState<PlatformCampaignDto[]>([]);
  useEffect(() => {
    if (blocked) {
      setList([]);
      return;
    }
    let alive = true;
    api
      .platformCampaigns(restaurantId)
      .then((l) => alive && setList(sortPlatformCampaigns(l)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [restaurantId, customerId, blocked]);
  return list;
}
