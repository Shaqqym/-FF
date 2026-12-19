/**
 * Arkadaşını davet et (referans kodu) kuralları. Müşteri uygulaması, admin
 * paneli ve API aynı değerleri kullanır.
 *
 * Her müşterinin bir referans kodu vardır. Yeni üye olan biri kayıtta bu kodu
 * girerse, yeni üyenin sepet tutarı (ürünler, teslimat ücreti hariç)
 * REFERRAL_MIN_ORDER_KURUS ve üzeri olan İLK teslim edilmiş siparişinde kod
 * sahibine bir kez REFERRAL_REWARD_POINTS ÜFFpara verilir.
 */
import type { Kurus } from './money.js';

/** Kod sahibine verilen ödül (ÜFFpara) */
export const REFERRAL_REWARD_POINTS = 25;
/** Ödül için yeni üyenin siparişinde gereken en az sepet tutarı (500 TL) */
export const REFERRAL_MIN_ORDER_KURUS: Kurus = 50_000;
/** Kod uzunluğu ve karıştırılmayan harf/rakamlar (0/O, 1/I/L yok) */
export const REFERRAL_CODE_LENGTH = 6;
export const REFERRAL_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Kullanıcının yazdığı kodu karşılaştırılabilir hale getirir (boşluk, küçük harf) */
export function normalizeReferralCode(input: string | null | undefined): string {
  return (input ?? '')
    .toLocaleUpperCase('en-US')
    .replace(/[^A-Z0-9]/g, '');
}

export function isReferralCodeFormat(code: string): boolean {
  return code.length === REFERRAL_CODE_LENGTH && [...code].every((c) => REFERRAL_CODE_ALPHABET.includes(c));
}

/** Müşterinin "Arkadaşını davet et" ekranı */
export interface ReferralSummaryDto {
  code: string;
  rewardPoints: number;
  minOrderAmount: Kurus;
  /** Bu kodla üye olanlar */
  invitedCount: number;
  /** Ödül kazandıran (uygun siparişini teslim almış) davetler */
  rewardedCount: number;
  /** Davetlerden kazanılan toplam ÜFFpara */
  earnedPoints: number;
  /** Davet edilenler (ad gizlenmiş: "Ahmet Y."), en yeni önce */
  invited: { name: string; joinedAt: string; rewarded: boolean }[];
}

/** Admin: müşteri detayındaki davet bilgisi */
export interface AdminCustomerReferral {
  code: string | null;
  referredBy: { id: string; name: string | null; phone: string } | null;
  /** Davet edenine ödül verildi mi (bu müşterinin siparişiyle) */
  rewardedAt: string | null;
  rewardOrderId: string | null;
  invited: {
    id: string;
    name: string | null;
    phone: string;
    joinedAt: string;
    rewardedAt: string | null;
  }[];
}

/** Admin: tüm davetler listesi */
export interface AdminReferralRow {
  referrer: { id: string; name: string | null; phone: string; code: string | null };
  invited: { id: string; name: string | null; phone: string };
  joinedAt: string;
  rewardedAt: string | null;
  rewardOrderId: string | null;
}

export interface AdminReferralList {
  totalInvited: number;
  totalRewarded: number;
  totalPointsGiven: number;
  rows: AdminReferralRow[];
}
