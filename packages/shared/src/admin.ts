import type { EarningsReport, OrderDto } from './api.js';
import type { Kurus } from './money.js';
import type { OrderStatus } from './orders.js';
import type { AdminCustomerReferral } from './referral.js';
import type { OpeningHours } from './service.js';
import type { ReportPeriod } from './time.js';

/**
 * ÜFF yönetim paneli (admin). Giriş, API'deki ADMIN_PASSWORD ile yapılır.
 * Kazanç = yalnızca teslim edilen siparişler (deliveredAt, Türkiye saati).
 */

export interface AdminLoginRequest {
  password: string;
}

export interface AdminLoginResponse {
  token: string;
  /** ISO tarih */
  expiresAt: string;
}

/** Ödeme ayrımı: online (kartla uygulamada) ve kapıda (nakit + kart) */
export interface PaymentSplit {
  online: { orderCount: number; total: Kurus };
  cash: { orderCount: number; total: Kurus };
  cardOnDelivery: { orderCount: number; total: Kurus };
}

export interface AdminRestaurantStats {
  /** Dönemde verilen tüm siparişler (iptal/ret dahil, createdAt'e göre) */
  orderCount: number;
  /** Dönemde teslim edilen siparişler (deliveredAt'e göre) */
  deliveredCount: number;
  cancelledCount: number;
  rejectedCount: number;
  /** (iptal + ret) / dönemde verilen sipariş; sipariş yoksa null */
  cancelRate: number | null;
  /** Teslim edilenlerin müşteriden alınan toplamı (+ puanla ödenen kısım) */
  revenue: Kurus;
  /** Ürün tutarı (teslimat ücreti hariç): komisyon bunun üzerinden */
  subtotal: Kurus;
  deliveryFee: Kurus;
  averageOrder: Kurus;
  payments: PaymentSplit;
  /** Restoranın oranı (%), kayıtta kabul edilen; yoksa varsayılan */
  commissionPercent: number;
  /** ÜFF komisyonu (ürün tutarı x oran) */
  commission: Kurus;
  /** Hazırlanıyor → Yolda arası ortalama dakika */
  avgPrepMinutes: number | null;
  /** Sipariş → Teslim arası ortalama dakika */
  avgDeliveryMinutes: number | null;
}

/**
 * Yönetimin koyduğu durum:
 * - active: normal
 * - suspended: askıya alındı (müşteri uygulamasında görünmez, sipariş alamaz; geri açılabilir)
 * - deleted: silindi (soft delete; geçmiş siparişler ve raporlar korunur)
 */
export type AdminRestaurantStatus = 'active' | 'suspended' | 'deleted';

export interface AdminRestaurantRow {
  id: string;
  status: AdminRestaurantStatus;
  suspendedAt: string | null;
  suspendReason: string | null;
  deletedAt: string | null;
  name: string;
  slug: string;
  city: string;
  address: string;
  phone: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  createdAt: string;
  /** Panelde "Açık" mı */
  isOpen: boolean;
  autoOpenClose: boolean;
  openingHours: OpeningHours | null;
  /** Çalışma saati girilmişse şu an saat içinde mi */
  withinHoursNow: boolean | null;
  /** "10:00 - 22:00" / "Bugün kapalı" / null (saat girilmemiş) */
  todayHours: string | null;
  busyExtraMinutes: number;
  menuItemCount: number;
  /** Şu an onay bekleyen / hazırlanan / yolda olan sipariş */
  activeOrderCount: number;
  lastOrderAt: string | null;
  rating: { average: number | null; count: number };
  stats: AdminRestaurantStats;
}

export interface AdminOverview {
  period: ReportPeriod;
  startDate: string;
  /** Dahil son gün */
  endDate: string;
  generatedAt: string;
  totals: AdminRestaurantStats & {
    /** Silinenler hariç */
    restaurantCount: number;
    suspendedCount: number;
    openCount: number;
    activeOrderCount: number;
    /** Dönemde en az bir sipariş alan restoran */
    restaurantsWithOrders: number;
  };
  /** Silinenler yalnızca dönemde siparişleri varsa listelenir (raporlar tutsun diye) */
  restaurants: AdminRestaurantRow[];
  /** Online ödemeler (yalnızca genel bakışta) */
  payments?: AdminPaymentsSummary;
}

/** Yönetim paneli: online kart ödemeleri (para tek ÜFF hesabında toplanır) */
export interface AdminPaymentsSummary {
  /** Sunucuda ödeme sağlayıcısı anahtarları var mı */
  enabled: boolean;
  sandbox: boolean;
  provider: string | null;
  /** Dönemde (ödeme anına göre) alınan ödemeler */
  paidCount: number;
  paidTotal: Kurus;
  /** Dönemde iade edilenler */
  refundedCount: number;
  refundedTotal: Kurus;
  /** Eski kayıtlar: cüzdan kaldırılmadan önce ÜFFpara olarak iade edilenler */
  walletRefundedCount?: number;
  walletRefundedTotal?: Kurus;
  /** Eski kayıtlar: karta iadesi bekleyenler (zamanlayıcı dakikada bir iade eder) */
  refundPendingCount?: number;
  /** Şu an ödeme sayfasında bekleyen siparişler */
  awaitingCount: number;
  /** İadesi başarısız olanlar (tüm zamanlar): elle ilgilenilmeli */
  refundFailed: AdminPaymentProblem[];
}

export interface AdminPaymentProblem {
  orderId: string;
  code: string;
  restaurantName: string;
  customerName: string;
  customerPhone: string;
  total: Kurus;
  error: string | null;
  createdAt: string;
}

export interface AdminSuspendRequest {
  reason?: string | null;
}

/** Silme onayı: restoranın adı birebir yazılmalı */
export interface AdminDeleteRestaurantRequest {
  confirmName: string;
}

// ---- Müşteriler ----

export type AdminCustomerSort = 'recent' | 'spent' | 'orders' | 'newest';

export interface AdminCustomerRow {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
  /** Şifreli hesap açtı mı (yoksa yalnızca misafir sipariş vermiş) */
  registered: boolean;
  createdAt: string;
  kvkkAcceptedAt: string | null;
  pointsBalance: number;
  orderCount: number;
  deliveredCount: number;
  /** İptal + ret */
  cancelledCount: number;
  /** Teslim edilen siparişlerin toplamı (puanla ödenen kısım dahil) */
  totalSpent: Kurus;
  lastOrderAt: string | null;
  lastAddress: string | null;
  lastArea: string | null;
  /** Kaç restoran engelledi */
  blockedByCount: number;
}

export interface AdminCustomerList {
  total: number;
  page: number;
  pageSize: number;
  totals: { customerCount: number; registeredCount: number; orderingCount: number };
  customers: AdminCustomerRow[];
}

export interface AdminCustomerOrder extends AdminRecentOrder {
  restaurantId: string;
  restaurantName: string;
  deliveryAddress: string;
  itemSummary: string;
}

export interface AdminCustomerDetail {
  customer: AdminCustomerRow;
  /** Siparişlerde kullandığı adresler, en son kullanılan önce */
  addresses: { address: string; area: string | null; orderCount: number; lastUsedAt: string }[];
  orders: AdminCustomerOrder[];
  reviews: {
    id: string;
    restaurantName: string;
    restaurantRating: number;
    orderRating: number;
    comment: string | null;
    createdAt: string;
  }[];
  blocks: { restaurantName: string; reason: string | null; createdAt: string }[];
  /** En çok sipariş verdiği restoranlar */
  favoriteRestaurants: { restaurantId: string; name: string; orderCount: number }[];
  /** Arkadaş daveti (eski sunucularda gelmeyebilir) */
  referral?: AdminCustomerReferral;
}

export interface AdminRecentOrder {
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: OrderDto['paymentMethod'];
  paymentStatus?: OrderDto['paymentStatus'];
  total: Kurus;
  customerName: string;
  deliveryArea: string | null;
  createdAt: string;
  deliveredAt: string | null;
}

export interface AdminRestaurantDetail {
  restaurant: AdminRestaurantRow;
  earnings: EarningsReport;
  recentOrders: AdminRecentOrder[];
  /** Son yorumlar */
  reviews: {
    id: string;
    restaurantRating: number;
    orderRating: number;
    comment: string | null;
    createdAt: string;
  }[];
}
