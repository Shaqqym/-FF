import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  iyzicoAuthorization,
  iyzicoPrice,
  iyzicoResponseSignature,
  IyzicoProvider,
  parseIyzicoPrice,
} from './providers/iyzico.provider.js';

const cfg = {
  apiKey: 'sandbox-key',
  secretKey: 'sandbox-secret',
  baseUrl: 'https://sandbox-api.iyzipay.com',
  fallbackEmail: 'musteri@uff.app',
  identityNumber: '11111111111',
};

describe('iyzico', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fiyatı iyzico biçimine çevirir', () => {
    expect(iyzicoPrice(12345)).toBe('123.45');
    expect(iyzicoPrice(12300)).toBe('123.0');
    expect(iyzicoPrice(12350)).toBe('123.5');
    expect(parseIyzicoPrice('123.45')).toBe(12345);
    expect(parseIyzicoPrice(123.5)).toBe(12350);
    expect(parseIyzicoPrice(undefined)).toBeNull();
  });

  it('IYZWSv2 başlığını resmi istemciyle aynı üretir', () => {
    const body = JSON.stringify({ locale: 'tr', token: 't' });
    const header = iyzicoAuthorization('k', 's', 'rnd', '/a/b', body);
    const sig = createHmac('sha256', 's').update(`rnd/a/b${body}`).digest('hex');
    expect(header).toBe(
      `IYZWSv2 ${Buffer.from(`apiKey:k&randomKey:rnd&signature:${sig}`).toString('base64')}`,
    );
  });

  it('ödeme formunu başlatır ve sonucu imzasıyla doğrular', async () => {
    const calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
    const responses: unknown[] = [
      { status: 'success', token: 'tok-1', paymentPageUrl: 'https://sandbox/pay/tok-1' },
    ];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({
        url,
        body: JSON.parse(init.body as string),
        headers: init.headers as Record<string, string>,
      });
      return new Response(JSON.stringify(responses.shift()));
    });
    const p = new IyzicoProvider(cfg);
    const s = await p.createCheckout({
      orderId: 'ord1',
      orderCode: 'AB12',
      amount: 25050,
      callbackUrl: 'https://api.example/api/payments/iyzico/callback',
      buyer: {
        id: 'u1',
        name: 'Ali Veli Yılmaz',
        phone: '05321234567',
        email: null,
        ip: '1.2.3.4',
        registeredAt: new Date('2026-01-01T00:00:00Z'),
      },
      address: { city: 'Isparta', text: 'Fatih Mah., Deneme Sk. 1' },
      restaurantName: 'Kebapçı',
    });
    expect(s).toEqual({ token: 'tok-1', paymentPageUrl: 'https://sandbox/pay/tok-1' });
    const init = calls[0]!;
    expect(init.url).toBe(
      'https://sandbox-api.iyzipay.com/payment/iyzipos/checkoutform/initialize/auth/ecom',
    );
    expect(init.headers.Authorization).toMatch(/^IYZWSv2 /);
    expect(init.body).toMatchObject({
      price: '250.5',
      paidPrice: '250.5',
      currency: 'TRY',
      basketId: 'ord1',
      buyer: { name: 'Ali Veli', surname: 'Yılmaz', gsmNumber: '+905321234567', email: 'musteri@uff.app' },
      basketItems: [{ price: '250.5', itemType: 'PHYSICAL' }],
    });

    const detail = {
      status: 'success',
      paymentStatus: 'SUCCESS',
      fraudStatus: 1,
      paymentId: '22416035',
      currency: 'TRY',
      basketId: 'ord1',
      conversationId: 'ord1',
      paidPrice: 250.5,
      price: 250.5,
      token: 'tok-1',
    };
    const signature = iyzicoResponseSignature(
      ['SUCCESS', '22416035', 'TRY', 'ord1', 'ord1', 250.5, 250.5, 'tok-1'],
      cfg.secretKey,
    );
    responses.push({ ...detail, signature });
    expect(await p.retrieveCheckout('tok-1')).toEqual({
      status: 'SUCCESS',
      paymentId: '22416035',
      orderId: 'ord1',
      paidAmount: 25050,
      errorMessage: null,
      cardUserKey: null,
    });

    // Sahte imza reddedilir
    responses.push({ ...detail, signature: 'x'.repeat(64) });
    await expect(p.retrieveCheckout('tok-1')).rejects.toThrow('doğrulanamadı');
  });

  it('iptal olmazsa iade dener', async () => {
    const paths: string[] = [];
    const responses = [
      { status: 'failure', errorMessage: 'gün sonu geçti' },
      { status: 'success' },
    ];
    vi.stubGlobal('fetch', async (url: string) => {
      paths.push(new URL(url).pathname);
      return new Response(JSON.stringify(responses.shift()));
    });
    await new IyzicoProvider(cfg).refund({ paymentId: '1', amount: 1000, ip: '127.0.0.1' });
    expect(paths).toEqual(['/payment/cancel', '/v2/payment/refund']);
  });

  it('anahtar yoksa kapalıdır', () => {
    const p = new IyzicoProvider(null);
    expect(p.configured).toBe(false);
  });

  it('kart saklama: anahtar ödeme formuna gider, kartlar listelenir ve silinir', async () => {
    const calls: { url: string; method: string; body: Record<string, unknown> }[] = [];
    const responses: unknown[] = [
      { status: 'success', token: 'tok-2', paymentPageUrl: 'https://sandbox/pay/tok-2' },
      {
        status: 'success',
        cardUserKey: 'cuk-1',
        cardDetails: [
          {
            cardToken: 'ct-1',
            cardAlias: 'Maaş kartım',
            binNumber: '552879',
            lastFourDigits: '0008',
            cardType: 'CREDIT_CARD',
            cardAssociation: 'MASTER_CARD',
            cardBankName: 'Halkbank',
          },
        ],
      },
      { status: 'success' },
    ];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method ?? 'GET', body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify(responses.shift()));
    });
    const p = new IyzicoProvider(cfg);
    await p.createCheckout({
      orderId: 'ord2',
      orderCode: 'CD34',
      amount: 10000,
      callbackUrl: 'https://api.example/cb',
      buyer: {
        id: 'u1',
        name: 'Ali Veli',
        phone: '05321234567',
        email: 'ali@gmail.com',
        ip: '1.2.3.4',
        registeredAt: new Date('2026-01-01T00:00:00Z'),
        cardUserKey: 'cuk-1',
      },
      address: { city: 'Isparta', text: 'Fatih Mah.' },
      restaurantName: 'Kebapçı',
    });
    expect(calls[0]!.body.cardUserKey).toBe('cuk-1');

    expect(await p.listCards('cuk-1')).toEqual([
      {
        token: 'ct-1',
        alias: 'Maaş kartım',
        bin: '552879',
        lastFour: '0008',
        association: 'MASTER_CARD',
        bankName: 'Halkbank',
        type: 'CREDIT_CARD',
      },
    ]);
    expect(calls[1]!.url).toBe('https://sandbox-api.iyzipay.com/cardstorage/cards');

    await p.deleteCard('cuk-1', 'ct-1');
    expect(calls[2]!.method).toBe('DELETE');
    expect(calls[2]!.url).toBe('https://sandbox-api.iyzipay.com/cardstorage/card');
    expect(calls[2]!.body).toMatchObject({ cardUserKey: 'cuk-1', cardToken: 'ct-1' });
  });
});
