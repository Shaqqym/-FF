/**
 * Müşteri Hesabım: kayıtta e-posta, e-posta/şifre değişikliği, giriş geçmişi,
 * hatalı denemede kilit, duyuru tercihleri, kayıtlı kartlar. Gerçek veritabanı
 * ister; yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import {
  LOGIN_MAX_FAILURES,
  type CustomerAuthResponse,
  type CustomerDto,
  type LoginAttemptDto,
  type SavedCardsResponse,
} from '@uff/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { PushService } from '../src/platform/push.service.js';

let dbReady = false;
try {
  const probe = new PrismaService();
  dbReady = (await probe.restaurant.count()) > 0;
  await probe.$disconnect();
} catch {
  dbReady = false;
}

describe.skipIf(!dbReady)('Müşteri Hesabım (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  const stamp = Date.now().toString().slice(-7);
  const phone = `0556${stamp}`;
  const otherPhone = `0555${stamp}`;
  const email = `musteri${stamp}@gmail.com`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { phone: { in: [phone, otherPhone] } } });
    await app?.close();
  });

  const signup = (p: string, mail?: string) =>
    request(baseUrl)
      .post('/api/auth/customer/signup')
      .send({ name: 'Hesap Deneme', phone: p, password: 'gizli1234', email: mail });

  it('kayıtta e-posta alınır; aynı e-posta ikinci hesapta kullanılamaz', async () => {
    const res = (await signup(phone, `  ${email.toUpperCase()} `).expect(201))
      .body as CustomerAuthResponse;
    expect(res.customer.email).toBe(email);
    expect(res.customer.preferences).toEqual({
      campaignPush: true,
      campaignEmail: false,
      campaignSms: false,
    });
    await signup(otherPhone, email).expect(409);
    await signup(otherPhone, 'gecersiz').expect(400);
    // Eski uygulama sürümü e-postasız kayıt olabilir
    const old = (await signup(otherPhone).expect(201)).body as CustomerAuthResponse;
    expect(old.customer.email).toBeNull();
  });

  it('giriş geçmişi, hatalı denemelerde kilit, şifre ve e-posta değişikliği', async () => {
    const login = (password: string) =>
      request(baseUrl)
        .post('/api/auth/customer/login')
        .set('User-Agent', 'okhttp/4.12.0')
        .send({ phone, password });

    await login('yanlis-sifre').expect(401);
    const ok = (await login('gizli1234').expect(200)).body as CustomerAuthResponse;
    const auth = { Authorization: `Bearer ${ok.token}` };

    const history = (await request(baseUrl).get('/api/auth/customer/login-history').set(auth).expect(200))
      .body as LoginAttemptDto[];
    expect(history.map((h) => h.success)).toEqual([true, false]);
    expect(history[1]!.reason).toBe('Şifre hatalı');
    expect(history[0]!.device).toBe('Android · Uygulama');

    // E-posta değişikliği şifre ister
    await request(baseUrl)
      .post('/api/auth/customer/email')
      .set(auth)
      .send({ email: `yeni${stamp}@gmail.com`, password: 'yanlis' })
      .expect(400);
    const changed = (
      await request(baseUrl)
        .post('/api/auth/customer/email')
        .set(auth)
        .send({ email: `yeni${stamp}@gmail.com`, password: 'gizli1234' })
        .expect(200)
    ).body as CustomerDto;
    expect(changed.email).toBe(`yeni${stamp}@gmail.com`);

    // Şifre değişince bu oturum açık kalır, diğerleri kapanır
    const second = (await login('gizli1234').expect(200)).body as CustomerAuthResponse;
    await request(baseUrl)
      .post('/api/auth/customer/password')
      .set(auth)
      .send({ currentPassword: 'yanlis', newPassword: 'yenisifre99' })
      .expect(400);
    await request(baseUrl)
      .post('/api/auth/customer/password')
      .set(auth)
      .send({ currentPassword: 'gizli1234', newPassword: 'yenisifre99' })
      .expect(200);
    await request(baseUrl).get('/api/auth/customer/me').set(auth).expect(200);
    await request(baseUrl)
      .get('/api/auth/customer/me')
      .set({ Authorization: `Bearer ${second.token}` })
      .expect(401);
    await login('gizli1234').expect(401);

    // Üst üste hatalı denemeler girişi kilitler (doğru şifreyle bile)
    for (let i = 1; i < LOGIN_MAX_FAILURES; i++) await login('yanlis').expect(401);
    await login('yenisifre99').expect(429);
  });

  it('duyuru tercihleri kaydedilir; kampanya bildirimi kapalıysa paket bildirimi gitmez', async () => {
    const ok = (
      await request(baseUrl)
        .post('/api/auth/customer/login')
        .send({ phone: otherPhone, password: 'gizli1234' })
        .expect(200)
    ).body as CustomerAuthResponse;
    const auth = { Authorization: `Bearer ${ok.token}` };
    const updated = (
      await request(baseUrl)
        .patch('/api/auth/customer/preferences')
        .set(auth)
        .send({ campaignPush: false, campaignEmail: true })
        .expect(200)
    ).body as CustomerDto;
    expect(updated.preferences).toEqual({
      campaignPush: false,
      campaignEmail: true,
      campaignSms: false,
    });

    const token = `ExponentPushToken[hesap-${stamp}]`;
    await request(baseUrl).post('/api/me/push-token').set(auth).send({ token }).expect((r) => {
      if (r.status >= 300) throw new Error(`push-token ${r.status}`);
    });
    const push = app.get(PushService);
    const before = push.sent.length;
    await push.toAllCustomers({ title: 'Paket', body: 'açıldı' });
    const sent = push.sent.slice(before).flatMap((s) => s.to);
    expect(sent).not.toContain(token);
    await prisma.pushToken.deleteMany({ where: { token } });
  });

  it('kayıtlı kartlar: ödeme sağlayıcısı yoksa boş liste', async () => {
    const ok = (
      await request(baseUrl)
        .post('/api/auth/customer/login')
        .send({ phone: otherPhone, password: 'gizli1234' })
        .expect(200)
    ).body as CustomerAuthResponse;
    const auth = { Authorization: `Bearer ${ok.token}` };
    const cards = (await request(baseUrl).get('/api/customer/cards').set(auth).expect(200))
      .body as SavedCardsResponse;
    expect(cards.cards).toEqual([]);
    await request(baseUrl).delete('/api/customer/cards/yok').set(auth).expect(404);
    await request(baseUrl).get('/api/customer/cards').expect(401);
  });
});
