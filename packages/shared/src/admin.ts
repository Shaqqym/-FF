import type { EarningsReport, OrderDto } from './api.js';
import type { Kurus } from './money.js';
import type { OrderStatus } from './orders.js';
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

export interface AdminRestaurantRow {
  id: string;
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
    restaurantCount: number;
    openCount: number;
    activeOrderCount: number;
    /** Dönemde en az bir sipariş alan restoran */
    restaurantsWithOrders: number;
  };
  restaurants: AdminRestaurantRow[];
}

export interface AdminRecentOrder {
  id: string;
  code: string;
  status: OrderStatus;
  paymentMethod: OrderDto['paymentMethod'];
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
