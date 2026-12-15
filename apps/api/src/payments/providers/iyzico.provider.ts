import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Kurus } from '@uff/shared';
import {
  PaymentProviderError,
  type CheckoutInput,
  type CheckoutResult,
  type CheckoutSession,
  type PaymentProvider,
  type RefundInput,
  type StoredCard,
} from '../payment-provider.js';

export const IYZICO_SANDBOX_URL = 'https://sandbox-api.iyzipay.com';
export const IYZICO_LIVE_URL = 'https://api.iyzipay.com';

export interface IyzicoConfig {
  apiKey: string;
  secretKey: string;
  /** https://sandbox-api.iyzipay.com (test) ya da https://api.iyzipay.com (canlı) */
  baseUrl: string;
  /** Müşterinin e-postası yoksa iyzico'ya gönderilecek adres (iyzico zorunlu tutuyor) */
  fallbackEmail: string;
  /** TC kimlik no istenmediği için iyzico'nun kabul ettiği varsayılan değer */
  identityNumber: string;
}

/** 12345 kuruş → "123.45", 12300 → "123.0" (iyzico'nun fiyat biçimi) */
export function iyzicoPrice(kurus: Kurus): string {
  const s = (kurus / 100).toString();
  return s.includes('.') ? s : `${s}.0`;
}

/** "123.45" / 123.45 → 12345 */
export function parseIyzicoPrice(v: unknown): Kurus | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/**
 * IYZWSv2 imzası: HMAC-SHA256(secret, rastgele + yol + gövde) (hex),
 * "apiKey:..&randomKey:..&signature:.." base64'lenir.
 */
export function iyzicoAuthorization(
  apiKey: string,
  secretKey: string,
  randomKey: string,
  path: string,
  body: string,
): string {
  const signature = createHmac('sha256', secretKey)
    .update(randomKey + path + body)
    .digest('hex');
  const params = `apiKey:${apiKey}&randomKey:${randomKey}&signature:${signature}`;
  return `IYZWSv2 ${Buffer.from(params).toString('base64')}`;
}

/** JSON'dan gelen sayı/metin değer → metin (diğerleri boş) */
const str = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
    ? String(v)
    : '';

/** Yanıt imzası: alanlar ":" ile birleştirilip HMAC-SHA256 (hex) */
export function iyzicoResponseSignature(
  fields: unknown[],
  secretKey: string,
): string {
  return createHmac('sha256', secretKey)
    .update(fields.map(str).join(':'))
    .digest('hex');
}

const pad = (n: number) => String(n).padStart(2, '0');
/** "YYYY-MM-DD HH:mm:ss" (Türkiye saati) */
function iyzicoDate(d: Date): string {
  const t = new Date(d.getTime() + 3 * 60 * 60 * 1000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`;
}

function splitName(full: string): { name: string; surname: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { name: parts[0] || 'Müşteri', surname: parts[0] || 'Müşteri' };
  return { name: parts.slice(0, -1).join(' '), surname: parts[parts.length - 1]! };
}

type IyzicoResponse = Record<string, unknown> & {
  status?: string;
  errorCode?: string;
  errorMessage?: string;
};

/**
 * iyzico Ödeme Formu (Checkout Form, ortak ödeme sayfası) entegrasyonu.
 * 3D Secure ve taksit seçimi iyzico sayfasında yapılır.
 * Belgeler: https://docs.iyzico.com (Checkout Form), resmi istemci:
 * github.com/iyzico/iyzipay-node
 */
export class IyzicoProvider implements PaymentProvider {
  readonly name = 'IYZICO' as const;
  private readonly logger = new Logger('iyzico');

  constructor(private readonly config: IyzicoConfig | null) {}

  get configured(): boolean {
    return !!this.config;
  }

  get sandbox(): boolean {
    return !this.config || this.config.baseUrl.includes('sandbox');
  }

  private cfg(): IyzicoConfig {
    if (!this.config)
      throw new PaymentProviderError('Online ödeme şu an kullanılamıyor');
    return this.config;
  }

  private post(path: string, payload: object): Promise<IyzicoResponse> {
    return this.request('POST', path, payload);
  }

  private async request(
    method: 'POST' | 'DELETE',
    path: string,
    payload: object,
  ): Promise<IyzicoResponse> {
    const cfg = this.cfg();
    const body = JSON.stringify(payload);
    const randomKey = `${Date.now()}${randomBytes(8).toString('hex')}`;
    let res: Response;
    try {
      res = await fetch(cfg.baseUrl.replace(/\/$/, '') + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-iyzi-rnd': randomKey,
          Authorization: iyzicoAuthorization(
            cfg.apiKey,
            cfg.secretKey,
            randomKey,
            path,
            body,
          ),
        },
        body,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      this.logger.warn(`${path} isteği başarısız: ${String(e)}`);
      throw new PaymentProviderError(
        'Ödeme sistemine ulaşılamadı, biraz sonra tekrar dene',
      );
    }
    const json = (await res.json().catch(() => null)) as IyzicoResponse | null;
    if (!json) {
      this.logger.warn(`${path}: geçersiz yanıt (HTTP ${res.status})`);
      throw new PaymentProviderError('Ödeme sisteminden geçersiz yanıt geldi');
    }
    return json;
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    const cfg = this.cfg();
    const { name, surname } = splitName(input.buyer.name);
    const price = iyzicoPrice(input.amount);
    const address = {
      contactName: input.buyer.name,
      city: input.address.city,
      country: 'Turkey',
      address: input.address.text,
    };
    const res = await this.post(
      '/payment/iyzipos/checkoutform/initialize/auth/ecom',
      {
        locale: 'tr',
        conversationId: input.orderId,
        price,
        paidPrice: price,
        currency: 'TRY',
        basketId: input.orderId,
        paymentGroup: 'PRODUCT',
        callbackUrl: input.callbackUrl,
        enabledInstallments: [1],
        // Kart saklama: müşterinin kayıtlı kartları formda çıkar, yeni kart kaydedilebilir
        ...(input.buyer.cardUserKey ? { cardUserKey: input.buyer.cardUserKey } : {}),
        buyer: {
          id: input.buyer.id,
          name,
          surname,
          gsmNumber: `+9${input.buyer.phone}`,
          email: input.buyer.email || cfg.fallbackEmail,
          identityNumber: cfg.identityNumber,
          registrationDate: iyzicoDate(input.buyer.registeredAt),
          lastLoginDate: iyzicoDate(new Date()),
          registrationAddress: input.address.text,
          ip: input.buyer.ip,
          city: input.address.city,
          country: 'Turkey',
        },
        shippingAddress: address,
        billingAddress: address,
        basketItems: [
          {
            id: input.orderCode,
            name: `${input.restaurantName} siparişi #${input.orderCode}`.slice(0, 200),
            category1: 'Yemek',
            itemType: 'PHYSICAL',
            price,
          },
        ],
      },
    );
    const token = typeof res.token === 'string' ? res.token : '';
    const url = typeof res.paymentPageUrl === 'string' ? res.paymentPageUrl : '';
    if (res.status !== 'success' || !token || !url) {
      this.logger.warn(
        `Ödeme formu açılamadı: ${res.errorCode ?? '-'} ${res.errorMessage ?? ''}`,
      );
      throw new PaymentProviderError(
        res.errorMessage
          ? `Ödeme başlatılamadı: ${res.errorMessage}`
          : 'Ödeme başlatılamadı',
      );
    }
    return { token, paymentPageUrl: url };
  }

  async retrieveCheckout(token: string): Promise<CheckoutResult> {
    const cfg = this.cfg();
    const res = await this.post('/payment/iyzipos/checkoutform/auth/ecom/detail', {
      locale: 'tr',
      token,
    });
    if (res.status !== 'success') {
      return {
        status: 'FAILURE',
        paymentId: null,
        orderId: typeof res.basketId === 'string' ? res.basketId : null,
        paidAmount: null,
        errorMessage: res.errorMessage ?? 'Ödeme sonucu alınamadı',
      };
    }
    // Yanıt imzası (iyzico gönderiyorsa) doğrulanır
    if (typeof res.signature === 'string') {
      const expected = iyzicoResponseSignature(
        [
          res.paymentStatus,
          res.paymentId,
          res.currency,
          res.basketId,
          res.conversationId,
          res.paidPrice,
          res.price,
          res.token,
        ],
        cfg.secretKey,
      );
      const a = Buffer.from(expected);
      const b = Buffer.from(res.signature);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        this.logger.error(`Ödeme sonucu imzası tutmadı (token ${token.slice(0, 8)}…)`);
        throw new PaymentProviderError('Ödeme sonucu doğrulanamadı');
      }
    }
    const paymentStatus = str(res.paymentStatus);
    const status: CheckoutResult['status'] =
      paymentStatus === 'SUCCESS' && res.fraudStatus !== -1
        ? 'SUCCESS'
        : paymentStatus === 'FAILURE' || res.fraudStatus === -1
          ? 'FAILURE'
          : 'PENDING';
    return {
      status,
      paymentId: str(res.paymentId) || null,
      orderId: typeof res.basketId === 'string' ? res.basketId : null,
      paidAmount: parseIyzicoPrice(res.paidPrice),
      errorMessage: res.errorMessage ?? null,
      cardUserKey: str(res.cardUserKey) || null,
    };
  }

  /** iyzico kart saklama: müşterinin kayıtlı kartları (maskeli) */
  async listCards(cardUserKey: string): Promise<StoredCard[]> {
    const res = await this.post('/cardstorage/cards', { locale: 'tr', cardUserKey });
    if (res.status !== 'success') {
      throw new PaymentProviderError(res.errorMessage ?? 'Kayıtlı kartlar alınamadı');
    }
    const list = Array.isArray(res.cardDetails) ? (res.cardDetails as Record<string, unknown>[]) : [];
    return list
      .filter((c) => str(c.cardToken))
      .map((c) => ({
        token: str(c.cardToken),
        alias: str(c.cardAlias) || null,
        bin: str(c.binNumber) || null,
        lastFour: str(c.lastFourDigits),
        association: str(c.cardAssociation) || null,
        bankName: str(c.cardBankName) || null,
        type: str(c.cardType) || null,
      }));
  }

  async deleteCard(cardUserKey: string, cardToken: string): Promise<void> {
    const res = await this.request('DELETE', '/cardstorage/card', {
      locale: 'tr',
      cardUserKey,
      cardToken,
    });
    if (res.status !== 'success')
      throw new PaymentProviderError(res.errorMessage ?? 'Kart silinemedi');
  }

  async refund(input: RefundInput): Promise<void> {
    // Aynı gün: iptal (masrafsız, tamamı). Gün sonu mutabakatından sonra: iade.
    const cancel = await this.post('/payment/cancel', {
      locale: 'tr',
      conversationId: input.paymentId,
      paymentId: input.paymentId,
      ip: input.ip,
    });
    if (cancel.status === 'success') return;
    const refund = await this.post('/v2/payment/refund', {
      locale: 'tr',
      conversationId: input.paymentId,
      paymentId: input.paymentId,
      price: iyzicoPrice(input.amount),
      currency: 'TRY',
      ip: input.ip,
    });
    if (refund.status === 'success') return;
    this.logger.warn(
      `İade başarısız (ödeme ${input.paymentId}): iptal: ${cancel.errorMessage ?? '-'}; iade: ${refund.errorMessage ?? '-'}`,
    );
    throw new PaymentProviderError(
      refund.errorMessage ?? cancel.errorMessage ?? 'İade yapılamadı',
    );
  }
}
