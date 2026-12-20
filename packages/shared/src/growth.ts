/**
 * Cüzdan, oyun, kampanya, yorum, sürpriz paket ve süre (geri sayım)
 * kuralları. Müşteri uygulaması, panel ve API aynı değerleri kullanır.
 */
import type { Kurus } from './money.js';

/** Cüzdan birimi: uygulamada "ÜFFpara" diye görünür (kodda "puan"). */
export const POINTS_NAME = 'ÜFFpara';

/** 1 ÜFFpara'nın TL karşılığı (kuruş). Değiştirmek için yalnızca bu satır yeter. */
export const POINT_VALUE_KURUS = 100;
/** Puan harcamak için cüzdanda en az bu kadar puan olmalı */
export const MIN_POINTS_TO_SPEND = 100;
/** Sipariş sonrası oyunu kazanınca verilen ÜFFpara (her siparişte 1 oyun hakkı) */
export const GAME_WIN_POINTS = 10;
/** Kelime bulmacasında tahmin hakkı ve süre */
export const GAME_MAX_ATTEMPTS = 3;
export const GAME_TIME_LIMIT_SECONDS = 90;

export const pointsToKurus = (points: number): Kurus => points * POINT_VALUE_KURUS;

/**
 * Siparişte kullanılabilecek puan: bakiye en az MIN_POINTS_TO_SPEND ise,
 * tutarı aşmayacak kadar (tam puan). Değilse 0.
 */
export function usablePoints(balance: number, payable: Kurus): number {
  if (balance < MIN_POINTS_TO_SPEND || payable <= 0) return 0;
  return Math.min(balance, Math.floor(payable / POINT_VALUE_KURUS));
}

export type CampaignType = 'PERCENT' | 'AMOUNT';

export interface CampaignDto {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  title: string;
  description: string | null;
  type: CampaignType;
  /** PERCENT: yüzde, AMOUNT: kuruş */
  value: number;
  minOrderAmount: Kurus;
  active: boolean;
  endsAt: string | null;
}

export interface CampaignInput {
  title: string;
  description?: string | null;
  type: CampaignType;
  value: number;
  minOrderAmount?: Kurus;
  active?: boolean;
  endsAt?: string | null;
}

/** Kampanyanın bu ara toplamda sağladığı indirim (kuruş) */
export function campaignDiscount(
  c: Pick<CampaignDto, 'type' | 'value' | 'minOrderAmount'>,
  subtotal: Kurus,
): Kurus {
  if (subtotal < c.minOrderAmount) return 0;
  const d = c.type === 'PERCENT' ? Math.round((subtotal * c.value) / 100) : c.value;
  return Math.max(0, Math.min(d, subtotal));
}

/** Kampanya şu an geçerli mi */
export function isCampaignLive(c: Pick<CampaignDto, 'active' | 'endsAt'>, now = Date.now()): boolean {
  return c.active && (!c.endsAt || new Date(c.endsAt).getTime() > now);
}

/** Ara toplama en çok indirim sağlayan geçerli kampanya */
export function bestCampaign<T extends CampaignDto>(campaigns: T[], subtotal: Kurus, now = Date.now()) {
  let best: { campaign: T; discount: Kurus } | null = null;
  for (const c of campaigns) {
    if (!isCampaignLive(c, now)) continue;
    const discount = campaignDiscount(c, subtotal);
    if (discount > 0 && (!best || discount > best.discount)) best = { campaign: c, discount };
  }
  return best;
}

export function campaignLabel(c: Pick<CampaignDto, 'type' | 'value' | 'minOrderAmount'>, format: (k: Kurus) => string) {
  const off = c.type === 'PERCENT' ? `%${c.value} indirim` : `${format(c.value)} indirim`;
  return c.minOrderAmount ? `${format(c.minOrderAmount)} ve üzeri sepette ${off}` : off;
}

/** Sürpriz paket boyu: müşteri porsiyonu görür, her boyun ayrı fiyat tavanı var */
export type PackageSize = 'SMALL' | 'MEDIUM' | 'LARGE';

export const PACKAGE_SIZES: readonly PackageSize[] = ['SMALL', 'MEDIUM', 'LARGE'];

export const PACKAGE_SIZE_INFO: Record<PackageSize, { label: string; portions: string; icon: string }> = {
  SMALL: { label: 'Küçük paket', portions: '1 porsiyon', icon: '🥡' },
  MEDIUM: { label: 'Orta paket', portions: '2-3 porsiyon', icon: '🍱' },
  LARGE: { label: 'Büyük paket', portions: '4+ porsiyon', icon: '🧺' },
};

/** "Orta paket · 2-3 porsiyon" */
export const packageSizeText = (size: PackageSize | undefined | null) => {
  const info = PACKAGE_SIZE_INFO[size ?? 'MEDIUM'];
  return `${info.label} · ${info.portions}`;
};

/** Yönetim panelinden değiştirilebilen fiyat tavanlarının varsayılanı (kuruş) */
export const DEFAULT_PACKAGE_MAX_PRICES: Record<PackageSize, Kurus> = {
  SMALL: 15_000,
  MEDIUM: 30_000,
  LARGE: 50_000,
};

export interface SurprisePackageDto {
  id: string;
  /** Eski kayıtlarda yoksa orta sayılır */
  size: PackageSize;
  restaurantId: string;
  restaurantName?: string;
  restaurantImageUrl?: string | null;
  title: string;
  description: string | null;
  originalPrice: Kurus;
  price: Kurus;
  quantity: number;
  remaining: number;
  availableUntil: string;
  cancelledAt: string | null;
  createdAt: string;
}

export interface SurprisePackageInput {
  size: PackageSize;
  title: string;
  description?: string | null;
  originalPrice: Kurus;
  price: Kurus;
  quantity: number;
  /** Kaç dakika satışta kalacak (15 dk - 12 saat) */
  durationMinutes: number;
}

export function isPackageLive(p: Pick<SurprisePackageDto, 'remaining' | 'availableUntil' | 'cancelledAt'>, now = Date.now()) {
  return !p.cancelledAt && p.remaining > 0 && new Date(p.availableUntil).getTime() > now;
}

/** Bir siparişte bir sürpriz paketten en fazla bu kadar alınabilir */
export const MAX_PACKAGES_PER_ORDER = 5;

export interface ReviewDto {
  id: string;
  orderId: string;
  restaurantRating: number;
  orderRating: number;
  comment: string | null;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
  /** "Ahmet Y." gibi kısaltılmış ad */
  customerName: string;
  /** Panelde: siparişin kodu ve ürünleri */
  orderCode?: string;
  orderItems?: string[];
}

export interface ReviewInput {
  restaurantRating: number;
  orderRating: number;
  comment?: string | null;
}

export interface RatingSummary {
  average: number;
  count: number;
}

export interface ReviewsPage {
  summary: RatingSummary & { orderAverage: number; distribution: number[] };
  reviews: ReviewDto[];
}

/** "Ahmet Yılmaz" → "Ahmet Y." */
export function maskName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'ÜFF müşterisi';
  const [first, ...rest] = parts;
  return rest.length ? `${first} ${rest[rest.length - 1]!.charAt(0).toLocaleUpperCase('tr-TR')}.` : first!;
}

export type PointReason =
  | 'GAME_WIN'
  | 'ORDER_PAYMENT'
  | 'ORDER_REFUND'
  | 'REFUND_TO_WALLET'
  | 'REFERRAL_REWARD'
  | 'CAMPAIGN_CASHBACK';

export const POINT_REASON_LABELS_TR: Record<PointReason, string> = {
  GAME_WIN: 'Oyun ödülü',
  ORDER_PAYMENT: 'Siparişte kullanıldı',
  ORDER_REFUND: 'Sipariş iptali, iade',
  REFUND_TO_WALLET: 'Sipariş iadesi (karttan cüzdana)',
  REFERRAL_REWARD: 'Arkadaş daveti ödülü',
  CAMPAIGN_CASHBACK: 'ÜFF kampanyası iadesi',
};

/** Karttan cüzdana iade: ödenen tutar kadar ÜFFpara (küsurat müşteri lehine yukarı yuvarlanır) */
export const kurusToPoints = (kurus: Kurus): number => Math.ceil(kurus / POINT_VALUE_KURUS);

export interface WalletDto {
  balance: number;
  balanceValue: Kurus;
  minToSpend: number;
  pointValue: Kurus;
  canSpend: boolean;
  entries: { id: string; amount: number; reason: PointReason; orderId: string | null; createdAt: string }[];
}

// Oyun tipleri ve durumu: games.ts

/**
 * Müşteri ekranındaki geri sayım: hazırlanma ve teslimat hedef zamanları.
 * Sipariş onaylanınca (Hazırlanıyor) saat işlemeye başlar.
 */
export function orderTimeline(o: {
  status: string;
  createdAt: string;
  preparingAt: string | null;
  onTheWayAt: string | null;
  prepMinutes: number;
  etaMinutes: number;
}) {
  const min = 60_000;
  const start = new Date(o.preparingAt ?? o.createdAt).getTime();
  const readyAt = start + o.prepMinutes * min;
  const travel = Math.max(5, o.etaMinutes - o.prepMinutes) * min;
  const deliverAt = o.onTheWayAt
    ? Math.max(new Date(o.onTheWayAt).getTime() + travel, start + o.etaMinutes * min)
    : Math.max(start + o.etaMinutes * min, readyAt + travel);
  return { readyAt, deliverAt };
}

/** "08:05" biçiminde kalan süre; geçtiyse null */
export function formatCountdown(ms: number): string | null {
  if (ms <= 0) return null;
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** Restoranın şu anki tahmini süreleri (yoğun mod dahil) */
export function effectiveTimes(r: { etaMinutes: number; prepMinutes?: number; busyExtraMinutes?: number }) {
  const extra = r.busyExtraMinutes ?? 0;
  return { prepMinutes: (r.prepMinutes ?? 15) + extra, etaMinutes: r.etaMinutes + extra, busy: extra > 0 };
}

/** Panelde yoğun moda alırken seçilebilen ek süreler (dakika) */
export const BUSY_EXTRA_OPTIONS = [10, 15, 20, 30, 45] as const;

/** Yapay zeka asistanı sohbet mesajı */
export interface AssistantMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantRequest {
  messages: AssistantMessage[];
  /** İsteğe bağlı menü fotoğrafı: base64 JPEG/PNG (data: öneki olmadan) */
  image?: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string } | null;
}

export interface AssistantResponse {
  reply: string;
  /** Asistanın yaptığı değişiklikler (ör. "3 ürün eklendi") */
  actions: string[];
  /** Menü değiştiyse panel menüyü yeniden yükler */
  menuChanged: boolean;
}

export interface AssistantStatus {
  enabled: boolean;
  model: string | null;
}
