import type { OpeningHours } from './service.js';

/**
 * Yönetim panelinden "Menü içe aktar": restoranın kendi Yemeksepeti /
 * Uber Eats (Trendyol Go) sayfasından ya da kaydedilmiş HTML / sayfa
 * metninden menü taslağı çıkarılır, yönetici düzeltip onaylar.
 */

export type MenuImportSource = 'url' | 'html' | 'text';
export type MenuImportPlatform = 'yemeksepeti' | 'ubereats' | 'trendyol' | 'other';
export type MenuImportMethod = 'yemeksepeti' | 'schema' | 'generic' | 'ai';

/** Desteklenen sayfa adresleri (yalnızca restoranın kendi mağaza sayfası). */
export const MENU_IMPORT_HOSTS: Record<string, MenuImportPlatform> = {
  'yemeksepeti.com': 'yemeksepeti',
  'ubereats.com': 'ubereats',
  'tgoyemek.com': 'trendyol',
  'trendyol.com': 'trendyol',
};

export const MENU_IMPORT_PLATFORM_LABELS: Record<MenuImportPlatform, string> = {
  yemeksepeti: 'Yemeksepeti',
  ubereats: 'Uber Eats',
  trendyol: 'Trendyol Go (Uber Eats)',
  other: 'Diğer',
};

export interface MenuImportDraftItem {
  name: string;
  description: string | null;
  /** Kuruş */
  price: number;
  /** Kaynak sayfadaki fotoğraf adresi (onaylanınca ÜFF'ye indirilir) */
  imageUrl: string | null;
  /** Boy/porsiyon seçeneğinden geldiyse adı, ör. "Büyük" */
  variant: string | null;
}

export interface MenuImportDraftCategory {
  name: string;
  items: MenuImportDraftItem[];
}

export interface MenuImportDraft {
  platform: MenuImportPlatform;
  method: MenuImportMethod;
  sourceUrl: string | null;
  restaurantName: string | null;
  openingHours: OpeningHours | null;
  /** Restoranın kapak fotoğrafı (sayfadaki büyük görsel), bulunduysa */
  coverImageUrl: string | null;
  categories: MenuImportDraftCategory[];
  /** Kontrol edilmesi gerekenler, ör. "3 üründe fiyat bulunamadı" */
  warnings: string[];
}

export interface MenuImportUrlRequest {
  url: string;
}

export interface MenuImportTextRequest {
  text: string;
  sourceUrl?: string | null;
}

export type MenuImportConsentMethod = 'sozlesme' | 'yazili' | 'eposta' | 'whatsapp' | 'sozlu';

export const MENU_IMPORT_CONSENT_LABELS: Record<MenuImportConsentMethod, string> = {
  sozlesme: 'Sözleşme / başvuru formu',
  yazili: 'Islak imzalı yazı',
  eposta: 'E-posta',
  whatsapp: 'WhatsApp / mesaj',
  sozlu: 'Sözlü (telefon / yüz yüze)',
};

export interface MenuImportConsent {
  /** İzni veren kişi, ör. "Ahmet Yılmaz (işletme sahibi)" */
  givenBy: string;
  method: MenuImportConsentMethod;
  /** "YYYY-MM-DD" */
  givenAt: string;
  note?: string | null;
}

export interface MenuImportCommitRequest {
  source: MenuImportSource;
  platform: MenuImportPlatform;
  sourceUrl: string | null;
  /** append: mevcut menüye ekle (aynı adlı ürün atlanır); replace: mevcut ürünleri menüden kaldır */
  mode: 'append' | 'replace';
  downloadImages: boolean;
  /** Bulunan çalışma saatlerini restorana da yaz */
  openingHours: OpeningHours | null;
  /** Verilirse indirilip restoranın kapak fotoğrafı yapılır */
  coverImageUrl?: string | null;
  categories: MenuImportDraftCategory[];
  consent: MenuImportConsent;
}

export type MenuImportImageStatus = 'none' | 'pending' | 'done' | 'failed';

export interface MenuImportRecord {
  id: string;
  createdAt: string;
  source: MenuImportSource;
  platform: MenuImportPlatform;
  sourceUrl: string | null;
  mode: 'append' | 'replace';
  consentBy: string;
  consentMethod: MenuImportConsentMethod;
  consentAt: string;
  consentNote: string | null;
  categoryCount: number;
  itemCount: number;
  skippedCount: number;
  imageStatus: MenuImportImageStatus;
  imageCount: number;
  imageFailed: number;
}

export interface MenuImportCommitResponse {
  record: MenuImportRecord;
}
