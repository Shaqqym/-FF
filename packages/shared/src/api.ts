/**
 * API istek ve yanıt tipleri. Müşteri uygulaması, restoran paneli ve API
 * aynı tipleri kullanır. Tutarlar kuruş cinsindendir.
 */
import type { Kurus } from './money.js';
import type { OrderStatus } from './orders.js';
import type { PaymentMethod, PaymentStatus } from './payments.js';
import type { ReportPeriod } from './time.js';
import type { CampaignDto, RatingSummary, SurprisePackageDto } from './growth.js';
import type { CourierDto, OpeningHours } from './service.js';

export interface RestaurantSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cuisines: string[];
  imageUrl: string | null;
  address: string;
  phone: string | null;
  etaMinutes: number;
  /** Tahmini hazırlanma süresi (dakika) */
  prepMinutes: number;
  /** Yoğun mod: 0 değilse sürelere eklenen dakika */
  busyExtraMinutes: number;
  minOrderAmount: Kurus;
  /** Müşteriden alınacak teslimat ücreti (ücretsiz teslimat kampanyasında 0) */
  deliveryFee: Kurus;
  /** Ücretsiz teslimat kampanyası varken restoranın normal teslimat ücreti */
  originalDeliveryFee?: Kurus;
  isOpen: boolean;
  /** Teslimat yapılan bölgeler (boş: her yere) */
  deliveryAreas: string[];
  /** Çalışma saatleri (Pazartesi..Pazar), girilmemişse null */
  openingHours: OpeningHours | null;
  /** Çalışma saatlerinde otomatik açılıp kapanır */
  autoOpenClose: boolean;
  /** Müşteri puanı (listede ve detayda gelir) */
  rating?: RatingSummary | null;
  /** Geçerli kampanya sayısı / satıştaki sürpriz paket sayısı (listede) */
  campaignCount?: number;
  packageCount?: number;
  /** Listede öne çıkarılan kampanya (en yenisi) */
  topCampaign?: Pick<CampaignDto, 'id' | 'title' | 'type' | 'value' | 'minOrderAmount'> | null;
}

export interface MenuItemDto {
  id: string;
  name: string;
  description: string | null;
  price: Kurus;
  available: boolean;
  /** Ürün fotoğrafı; "/api/..." ile başlıyorsa API adresine göre (bkz. imageSrc) */
  imageUrl: string | null;
}

/**
 * Fotoğraf adresini tam adrese çevirir. API kendi fotoğraflarını
 * "/api/images/<id>" olarak verir; tam adresler olduğu gibi kalır.
 */
export function imageSrc(apiUrl: string, imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
  return `${apiUrl.replace(/\/+$/, '')}${imageUrl.startsWith('/') ? '' : '/'}${imageUrl}`;
}

export interface MenuCategoryDto {
  id: string;
  name: string;
  items: MenuItemDto[];
}

export interface RestaurantDetail extends RestaurantSummary {
  categories: MenuCategoryDto[];
  campaigns: CampaignDto[];
  surprisePackages: SurprisePackageDto[];
}

export interface CreateOrderItem {
  menuItemId: string;
  quantity: number;
}

export interface CreateOrderRequest {
  restaurantId: string;
  items: CreateOrderItem[];
  /** Sürpriz paketler (rafta kalmasın) */
  surprisePackages?: { packageId: string; quantity: number }[];
  /** Teslimat bölgesi (DELIVERY_AREA_GROUPS içinden) */
  deliveryArea?: string;
  /** ÜFFpara puanıyla indirim (en az MIN_POINTS_TO_SPEND puan olmalı) */
  usePoints?: boolean;
  /**
   * Sepette seçilen kampanya. Verilmezse en çok indirim sağlayan uygulanır;
   * null: kampanya kullanma.
   */
  campaignId?: string | null;
  /**
   * ÜFF kampanyası (yönetim panelinden). Verilmezse en faydalı kodsuz
   * kampanya uygulanır; null: kullanma. couponCode doluysa o kodun kampanyası.
   */
  platformCampaignId?: string | null;
  couponCode?: string;
  paymentMethod: PaymentMethod;
  customerName: string;
  /** 05XXXXXXXXX biçiminde */
  customerPhone: string;
  deliveryAddress: string;
  note?: string;
}

export interface OrderItemDto {
  id: string;
  /** Sürpriz pakette null */
  menuItemId: string | null;
  surprisePackageId: string | null;
  name: string;
  quantity: number;
  unitPrice: Kurus;
}

export interface OrderDto {
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  /** Online ödeme durumu (kapıda ödemede NONE; eski sunucuda olmayabilir) */
  paymentStatus?: PaymentStatus;
  paidAt?: string | null;
  refundedAt?: string | null;
  /** Eski kayıtlar: iade tercihi süresi (cüzdan kaldırıldı, artık kullanılmaz) */
  refundChoiceUntil?: string | null;
  subtotal: Kurus;
  deliveryFee: Kurus;
  /** Ücretsiz teslimat kampanyasıyla alınmayan teslimat ücreti */
  deliveryFeeWaived?: Kurus;
  campaignDiscount: Kurus;
  campaignTitle: string | null;
  pointsUsed: number;
  pointsDiscount: Kurus;
  /** ÜFF kampanyası indirimi (ÜFF karşılar, restoran kazancına dahil) */
  platformDiscount?: Kurus;
  platformCampaignTitle?: string | null;
  /** Teslimde verilecek ÜFFpara (iade kampanyası) */
  platformCashback?: number;
  /** Ödenecek tutar (kapıda ya da online; indirimler düşülmüş) */
  total: Kurus;
  prepMinutes: number;
  etaMinutes: number;
  preparingAt: string | null;
  onTheWayAt: string | null;
  /** Müşteri bu siparişi puanladı mı */
  reviewed?: boolean;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryArea: string | null;
  /** Yola çıkarken restoranın seçtiği kurye */
  courierName: string | null;
  courierPhone: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
  restaurant: { id: string; name: string; address: string; phone: string | null };
  items: OrderItemDto[];
}

export interface UpdateOrderStatusRequest {
  status: OrderStatus;
  /** Yola çıkarken (ON_THE_WAY) kurye; müşteri "Kuryeyi ara" ile arar */
  courier?: CourierDto | null;
}

/** Restoran paneli: menü yönetimi (satıştan kaldırılan ürünler de gelir) */
export interface PanelMenuItem extends MenuItemDto {
  categoryId: string | null;
  sortOrder: number;
}

export interface PanelMenuCategory {
  id: string;
  name: string;
  sortOrder: number;
}

export interface PanelMenu {
  categories: PanelMenuCategory[];
  items: PanelMenuItem[];
}

export interface MenuCategoryInput {
  name: string;
  sortOrder?: number;
}

export interface MenuItemInput {
  name: string;
  description?: string | null;
  price: Kurus;
  categoryId?: string | null;
  available?: boolean;
  sortOrder?: number;
}

/** Restoran ayarları (hepsi isteğe bağlı; gönderilenler güncellenir) */
export interface RestaurantSettingsInput {
  name?: string;
  description?: string | null;
  address?: string;
  phone?: string | null;
  cuisines?: string[];
  etaMinutes?: number;
  prepMinutes?: number;
  busyExtraMinutes?: number;
  minOrderAmount?: Kurus;
  deliveryFee?: Kurus;
  isOpen?: boolean;
  deliveryAreas?: string[];
  openingHours?: OpeningHours | null;
  autoOpenClose?: boolean;
}

export interface EarningsBucket {
  /** Gün (YYYY-MM-DD) ya da günlük raporda saat ("14") */
  key: string;
  label: string;
  orderCount: number;
  total: Kurus;
}

/** Kazanç raporu: yalnızca teslim edilen siparişler sayılır */
export interface EarningsReport {
  period: ReportPeriod;
  startDate: string;
  /** Dahil son gün */
  endDate: string;
  orderCount: number;
  /** Müşteriden alınan toplam (ürünler + teslimat) */
  total: Kurus;
  subtotal: Kurus;
  deliveryFee: Kurus;
  averageOrder: Kurus;
  byPaymentMethod: { method: PaymentMethod; orderCount: number; total: Kurus }[];
  cancelledCount: number;
  rejectedCount: number;
  buckets: EarningsBucket[];
}

/** ORDER_STATUS_CHANGED olayının içeriği */
export interface OrderStatusChangedEvent {
  orderId: string;
  status: OrderStatus;
}

/** API hata yanıtı; message her zaman Türkçe ve kullanıcıya gösterilebilir */
export interface ApiError {
  statusCode: number;
  message: string;
}

/** Türkiye cep telefonu: 05XXXXXXXXX. Boşluk ve +90 önekini temizler. */
export function normalizeTrPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let local = digits;
  if (digits.length === 12 && digits.startsWith('90')) local = `0${digits.slice(2)}`;
  else if (digits.length === 10) local = `0${digits}`;
  return /^05\d{9}$/.test(local) ? local : null;
}
