/**
 * Restoranın hizmet koşulları: teslimat mahalleleri, çalışma saatleri,
 * kuryeler ve engellenen müşteriler.
 */

// ---- Teslimat bölgeleri ----

/**
 * Sipariş verilebilecek bölgeler (Isparta). Merkez ilçede mahalle mahalle,
 * diğer ilçelerde ilçenin tamamı seçilir. Eksik mahalle buraya eklenir.
 */
export const ISPARTA_MERKEZ_NEIGHBORHOODS = [
  'Akkent',
  'Anadolu',
  'Ayazmana',
  'Bağlar',
  'Bahçelievler',
  'Batıkent',
  'Binbirevler',
  'Çelebiler',
  'Çünür',
  'Davraz',
  'Dere',
  'Doğancı',
  'Emre',
  'Fatih',
  'Gazi Kemal',
  'Gülcü',
  'Gülevler',
  'Gülistan',
  'Halife Sultan',
  'Halıkent',
  'Hisar',
  'Hızırbey',
  'Işıkkent',
  'İskender',
  'İstiklal',
  'Karaağaç',
  'Keçeci',
  'Kepeci',
  'Kurtuluş',
  'Kutlubey',
  'Mehmet Tönge',
  'Modern Evler',
  'Muzaffer Türkeş',
  'Pirimehmet',
  'Sanayi',
  'Sermet',
  'Sidre',
  'Sülübey',
  'Turan',
  'Vatan',
  'Yayla',
  'Yedişehitler',
  'Yenice',
  'Zafer',
] as const;

export const ISPARTA_OTHER_DISTRICTS = [
  'Aksu',
  'Atabey',
  'Eğirdir',
  'Gelendost',
  'Gönen',
  'Keçiborlu',
  'Senirkent',
  'Sütçüler',
  'Şarkikaraağaç',
  'Uluborlu',
  'Yalvaç',
  'Yenişarbademli',
] as const;

export interface DeliveryAreaGroup {
  label: string;
  /** Seçilebilen bölge adları; sipariş ve ayarlarda bu adlar saklanır */
  areas: string[];
}

/** Bölge adı: Merkez'de "Mahalle Mah.", ilçelerde "İlçe (tüm ilçe)" */
export const DELIVERY_AREA_GROUPS: DeliveryAreaGroup[] = [
  {
    label: 'Isparta Merkez',
    areas: ISPARTA_MERKEZ_NEIGHBORHOODS.map((n) => `${n} Mah.`),
  },
  {
    label: 'Diğer ilçeler',
    areas: ISPARTA_OTHER_DISTRICTS.map((d) => `${d} (tüm ilçe)`),
  },
];

export const ALL_DELIVERY_AREAS: string[] = DELIVERY_AREA_GROUPS.flatMap((g) => g.areas);

export function isDeliveryArea(value: string): boolean {
  return ALL_DELIVERY_AREAS.includes(value);
}

/** Restoran bu bölgeye teslim ediyor mu (liste boşsa her yere) */
export function servesArea(deliveryAreas: readonly string[], area: string | null | undefined): boolean {
  if (!deliveryAreas.length) return true;
  return !!area && deliveryAreas.includes(area);
}

// ---- Çalışma saatleri (Türkiye saati) ----

/** Bir günün çalışma saati; null = o gün kapalı. Kapanış açılıştan küçükse gece yarısını geçer. */
export interface DayHours {
  /** "HH:MM" */
  open: string;
  /** "HH:MM" (ör. 02:00 = ertesi gece 2) */
  close: string;
}

/** Pazartesi'den Pazar'a 7 gün */
export type OpeningHours = (DayHours | null)[];

export const WEEKDAY_LABELS_TR = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
] as const;

export const DEFAULT_OPENING_HOURS: OpeningHours = Array.from({ length: 7 }, () => ({
  open: '10:00',
  close: '22:00',
}));

const TR_OFFSET_MS = 3 * 60 * 60 * 1000;

export function isTimeText(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return h * 60 + m;
};

/** Türkiye saatiyle haftanın günü (Pazartesi = 0) ve günün dakikası */
export function trWeekMinute(at: Date | number = Date.now()): { day: number; minute: number } {
  const d = new Date(new Date(at).getTime() + TR_OFFSET_MS);
  return { day: (d.getUTCDay() + 6) % 7, minute: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** Çalışma saatlerine göre o an açık olmalı mı */
export function isWithinHours(hours: OpeningHours, at: Date | number = Date.now()): boolean {
  const { day, minute } = trWeekMinute(at);
  const today = hours[day];
  if (today) {
    const open = minutes(today.open);
    const close = minutes(today.close);
    if (close > open ? minute >= open && minute < close : minute >= open) return true;
  }
  // Dünün gece yarısını geçen saatleri (ör. 18:00-02:00)
  const yesterday = hours[(day + 6) % 7];
  if (yesterday) {
    const open = minutes(yesterday.open);
    const close = minutes(yesterday.close);
    if (close <= open && minute < close) return true;
  }
  return false;
}

/** Bugünün saatleri metin olarak, ör. "10:00 - 22:00" ya da "Bugün kapalı" */
export function todayHoursText(hours: OpeningHours, at: Date | number = Date.now()): string {
  const today = hours[trWeekMinute(at).day];
  return today ? `${today.open} - ${today.close}` : 'Bugün kapalı';
}

// ---- Kuryeler ----

export interface CourierDto {
  name: string;
  /** 05XXXXXXXXX */
  phone: string;
}

export const MAX_COURIERS = 20;

// ---- Engellenen müşteriler ----

export interface CustomerBlockDto {
  id: string;
  customerName: string;
  customerPhone: string;
  reason: string | null;
  createdAt: string;
}

export interface BlockCustomerRequest {
  /** Engellenecek müşterinin bu restorana verdiği bir sipariş */
  orderId: string;
  reason?: string | null;
}
