/**
 * ÜFF kampanyaları: yönetim panelinden açılır, maliyetini ÜFF karşılar.
 * Restoranın kazancı ve komisyonu değişmez (ÜFFpara ile ödemede olduğu gibi
 * indirim tutarı restorana ÜFF tarafından ödenir). Restoranın kendi
 * kampanyasıyla birlikte kullanılabilir; bir siparişte en fazla bir ÜFF
 * kampanyası uygulanır.
 */
import type { Kurus } from './money.js';
import type { CampaignType } from './growth.js';
import { POINT_VALUE_KURUS } from './growth.js';

/** DISCOUNT: sepette indirim, CASHBACK: teslimde ÜFFpara iadesi */
export type PlatformCampaignKind = 'DISCOUNT' | 'CASHBACK';

export const PLATFORM_CAMPAIGN_KIND_LABELS: Record<PlatformCampaignKind, string> = {
  DISCOUNT: 'Sepet indirimi',
  CASHBACK: 'ÜFFpara iadesi',
};

/** Müşteriye gösterilen ÜFF kampanyası */
export interface PlatformCampaignDto {
  id: string;
  title: string;
  description: string | null;
  kind: PlatformCampaignKind;
  type: CampaignType;
  /** PERCENT: yüzde, AMOUNT: kuruş (iadede kuruş / 100 = ÜFFpara) */
  value: number;
  /** Yüzdelik kampanyada en fazla (kuruş) */
  maxAmount: Kurus | null;
  minOrderAmount: Kurus;
  firstOrderOnly: boolean;
  /** Boşsa tüm restoranlar */
  restaurantIds: string[];
  startsAt: string | null;
  endsAt: string | null;
  /** Kuponla gelen kampanya (müşteri kodu yazdı) */
  viaCode?: boolean;
  /** Herkese açık kupon kodu (restoran kapaklarında gösterilir); gizli kuponda yok */
  code?: string | null;
}

/** Yönetim paneli: tüm alanlar + kullanım */
export interface AdminPlatformCampaignDto extends PlatformCampaignDto {
  code: string | null;
  /** Gizli kupon: yalnızca kodu bilen kullanır, hiçbir yerde gösterilmez */
  hidden: boolean;
  perCustomerLimit: number | null;
  active: boolean;
  createdAt: string;
  /** Teslim edilen ya da süren siparişler (iptal/ret/ödenmemiş hariç) */
  usedCount: number;
  /** Bu siparişlerde verilen toplam indirim (kuruş) */
  totalDiscount: Kurus;
  /** Verilen / verilecek toplam ÜFFpara */
  totalCashbackPoints: number;
}

export interface PlatformCampaignInput {
  title: string;
  description?: string | null;
  kind: PlatformCampaignKind;
  type: CampaignType;
  value: number;
  maxAmount?: Kurus | null;
  minOrderAmount?: Kurus;
  /** Boş / null: kodsuz (herkese görünür) */
  code?: string | null;
  /** Kuponu gizle (yalnızca kodu bilen kullanır) */
  hidden?: boolean;
  firstOrderOnly?: boolean;
  /** null: sınırsız */
  perCustomerLimit?: number | null;
  restaurantIds?: string[];
  startsAt?: string | null;
  endsAt?: string | null;
  active?: boolean;
}

export const COUPON_CODE_RE = /^[A-Z0-9]{3,20}$/;

/** Kupon kodunu karşılaştırma biçimine getirir: boşluksuz, büyük harf */
export function normalizeCouponCode(code: string): string {
  return code.replace(/\s+/g, '').toLocaleUpperCase('tr-TR')
    .replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G')
    .replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
}

type Calc = Pick<PlatformCampaignDto, 'type' | 'value' | 'maxAmount' | 'minOrderAmount'>;

/**
 * Kampanyanın kuruş karşılığı. base: restoran kampanyası düşüldükten sonraki
 * sepet tutarı (teslimat hariç). Alt sınır sağlanmazsa 0.
 */
export function platformCampaignAmount(c: Calc, base: Kurus): Kurus {
  if (base <= 0 || base < c.minOrderAmount) return 0;
  let amount = c.type === 'PERCENT' ? Math.round((base * c.value) / 100) : c.value;
  if (c.type === 'PERCENT' && c.maxAmount) amount = Math.min(amount, c.maxAmount);
  return Math.max(0, Math.min(amount, base));
}

/** Sepet indirimi (kuruş); iade kampanyasında 0 */
export function platformDiscount(c: Calc & Pick<PlatformCampaignDto, 'kind'>, base: Kurus): Kurus {
  return c.kind === 'DISCOUNT' ? platformCampaignAmount(c, base) : 0;
}

/** Teslimde verilecek ÜFFpara; indirim kampanyasında 0 */
export function platformCashbackPoints(c: Calc & Pick<PlatformCampaignDto, 'kind'>, base: Kurus): number {
  return c.kind === 'CASHBACK' ? Math.floor(platformCampaignAmount(c, base) / POINT_VALUE_KURUS) : 0;
}

/** Şu an geçerli mi (aktif ve tarih aralığında) */
export function isPlatformCampaignLive(
  c: Pick<PlatformCampaignDto, 'startsAt' | 'endsAt'> & { active?: boolean },
  now = Date.now(),
): boolean {
  if (c.active === false) return false;
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return false;
  return !c.endsAt || new Date(c.endsAt).getTime() > now;
}

export function platformCampaignAppliesTo(c: Pick<PlatformCampaignDto, 'restaurantIds'>, restaurantId: string) {
  return !c.restaurantIds.length || c.restaurantIds.includes(restaurantId);
}

/**
 * Müşteriye en faydalı kodsuz kampanya. Kuponlu kampanyalar müşteri kodu
 * uygulamadan (ya da kupona dokunmadan) kendiliğinden seçilmez.
 */
export function bestPlatformCampaign<T extends PlatformCampaignDto>(campaigns: T[], base: Kurus) {
  let best: { campaign: T; value: Kurus } | null = null;
  for (const c of campaigns) {
    if (c.viaCode || c.code) continue;
    const value = platformCampaignAmount(c, base);
    if (value > 0 && (!best || value > best.value)) best = { campaign: c, value };
  }
  return best;
}

/** "%15 indirim (en fazla 75 TL), 200 TL ve üzeri" gibi kısa açıklama */
export function platformCampaignLabel(
  c: Pick<PlatformCampaignDto, 'kind' | 'type' | 'value' | 'maxAmount' | 'minOrderAmount' | 'firstOrderOnly'>,
  format: (k: Kurus) => string,
) {
  const what = c.kind === 'CASHBACK' ? 'ÜFFpara iadesi' : 'indirim';
  let s =
    c.type === 'PERCENT'
      ? `%${c.value} ${what}${c.maxAmount ? ` (en fazla ${format(c.maxAmount)})` : ''}`
      : c.kind === 'CASHBACK'
        ? `${Math.floor(c.value / POINT_VALUE_KURUS)} ÜFFpara iadesi`
        : `${format(c.value)} indirim`;
  if (c.minOrderAmount) s = `${format(c.minOrderAmount)} ve üzeri sepette ${s}`;
  if (c.firstOrderOnly) s += ' · ilk siparişe özel';
  return s;
}

/** Kapak rozeti için kısa metin: "%20 indirim", "50 TL indirim", "%10 ÜFFpara" */
export function platformCampaignShort(
  c: Pick<PlatformCampaignDto, 'kind' | 'type' | 'value'>,
  format: (k: Kurus) => string,
) {
  if (c.kind === 'CASHBACK')
    return c.type === 'PERCENT'
      ? `%${c.value} ÜFFpara`
      : `${Math.floor(c.value / POINT_VALUE_KURUS)} ÜFFpara`;
  return c.type === 'PERCENT' ? `%${c.value} indirim` : `${format(c.value)} indirim`;
}

/** Gösterim sırası: önce kodsuz indirimler, sonra kuponlar, en son ÜFFpara iadeleri */
const showRank = (c: Pick<PlatformCampaignDto, 'kind' | 'code'>) => (c.kind === 'CASHBACK' ? 2 : c.code ? 1 : 0);
export function sortPlatformCampaigns<T extends PlatformCampaignDto>(campaigns: T[]): T[] {
  return [...campaigns].sort((a, b) => showRank(a) - showRank(b));
}

/** Restorana uygun ÜFF kampanyaları, gösterim sırasıyla */
export function platformCampaignsFor<T extends PlatformCampaignDto>(campaigns: T[], restaurantId: string): T[] {
  return sortPlatformCampaigns(campaigns.filter((c) => platformCampaignAppliesTo(c, restaurantId)));
}
