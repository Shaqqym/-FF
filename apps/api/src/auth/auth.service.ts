import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  KVKK_VERSION,
  LAUNCH_CITY,
  normalizeTrPhone,
  type AddRestaurantRequest,
  type ChangePasswordRequest,
  type CustomerAuthResponse,
  type CustomerDto,
  type CustomerEmailChangeRequest,
  type CustomerLoginRequest,
  type CustomerPreferences,
  LOGIN_LOCK_MINUTES,
  LOGIN_MAX_FAILURES,
  type LoginAttemptDto,
  type CustomerSignupRequest,
  type RestaurantAuthResponse,
  type RestaurantLoginRequest,
  type RestaurantSessionDto,
  type RestaurantSignupRequest,
  type EarningsAccessDto,
} from '@uff/shared';
import { createHash, randomBytes } from 'node:crypto';
import { wasDeletedBefore } from '../account/deleted-identity.js';
import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReferralService } from '../referral/referral.service.js';
import {
  summarySelect,
  toSummary,
} from '../restaurants/restaurants.service.js';
import { LoginLimiter } from '../admin/admin-token.js';
import { hashPassword, verifyPassword } from './password.js';
import { commissionPercent, TERMS_VERSION } from './restaurant-terms.js';
import { slugify } from './slug.js';

/** Oturum süresi: 30 gün */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Doğrulanmış panel isteğinin sahibi */
export interface RestaurantAuth {
  userId: string;
  /** Bu oturumda açık olan restoran */
  restaurantId: string;
  /** Panel oturumunun kimliği (restoran değiştirmek için) */
  sessionId: string;
  /** Kazançlar şifreyle açıldıysa bu zamana kadar açık */
  earningsUnlockedUntil?: Date | null;
}

/** Kazançlar şifreyle açıldıktan sonra açık kalma süresi */
export const EARNINGS_UNLOCK_MS = 15 * 60 * 1000;

export function earningsUnlocked(auth: RestaurantAuth, now = new Date()) {
  return !!auth.earningsUnlockedUntil && auth.earningsUnlockedUntil > now;
}

/** Doğrulanmış müşteri isteğinin sahibi */
export interface CustomerAuth {
  userId: string;
  /** Müşteri oturumunun kimliği (şifre değişince diğerleri kapanır) */
  sessionId?: string;
}

/** Giriş isteğinin geldiği yer (Hesabım > Güvenlik'te gösterilir) */
export interface ClientInfo {
  ip?: string | null;
  userAgent?: string | null;
}

/** User-Agent → kısa cihaz adı ("Android", "iPhone", "Web · Chrome" ...) */
export function deviceLabel(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const app = /okhttp|Expo|ÜFF|UFF|CFNetwork|Dalvik/i.test(ua) ? 'Uygulama' : null;
  const os = /iPhone|iPad|iOS|CFNetwork|Darwin/i.test(ua)
    ? 'iPhone'
    : /Android|okhttp|Dalvik/i.test(ua)
      ? 'Android'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS/i.test(ua)
          ? 'Mac'
          : /Linux/i.test(ua)
            ? 'Linux'
            : null;
  const browser = app
    ? null
    : /Edg\//.test(ua)
      ? 'Edge'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null;
  const parts = [os, app ?? (browser ? `Web · ${browser}` : null)].filter(Boolean);
  return parts.length ? parts.join(' · ') : ua.slice(0, 60);
}

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const restaurantSessionSelect = {
  ...summarySelect,
  commissionBps: true,
  suspendedAt: true,
  suspendReason: true,
} as const;

type SessionRestaurantRow = Prisma.RestaurantGetPayload<{
  select: typeof restaurantSessionSelect;
}>;

/** Hesabın yönettiği (silinmemiş) restoranlar: sahibi olduğu ya da ilk restoranı */
const ownedBy = (userId: string): Prisma.RestaurantWhereInput => ({
  deletedAt: null,
  OR: [{ ownerId: userId }, { staff: { some: { id: userId } } }],
});

function toSession(
  user: {
    id: string;
    name: string | null;
    email: string | null;
    phone: string;
  },
  current: SessionRestaurantRow,
  owned: {
    id: string;
    name: string;
    address: string;
    isOpen: boolean;
    suspendedAt: Date | null;
  }[],
): RestaurantSessionDto {
  const { commissionBps, suspendedAt, suspendReason, ...restaurant } = current;
  return {
    owner: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    restaurant: toSummary(restaurant),
    restaurants: owned.map(({ suspendedAt: s, ...r }) => ({
      ...r,
      suspended: !!s,
    })),
    commissionPercent: commissionBps === null ? null : commissionBps / 100,
    suspension: suspendedAt
      ? { at: suspendedAt.toISOString(), reason: suspendReason }
      : null,
  };
}

type NewRestaurantInput = Pick<
  RestaurantSignupRequest,
  'restaurantName' | 'address' | 'restaurantPhone' | 'cuisines' | 'termsVersion'
>;

const TERMS_CHANGED =
  'Şartlar güncellendi. Sayfayı yenileyip yeni şartları okuyun.';

const OWNER_EXISTS =
  'Bu e-posta ya da telefonla kayıtlı bir restoran hesabı var. Yeni restoranı aynı hesaba eklemek için o hesabın şifresini yazın ya da giriş yapıp "Yeni restoran ekle"yi kullanın.';

const customerSelect = {
  id: true,
  name: true,
  phone: true,
  email: true,
  kvkkVersion: true,
  kvkkAcceptedAt: true,
  createdAt: true,
  notifyCampaignPush: true,
  notifyCampaignEmail: true,
  notifyCampaignSms: true,
  campaignsBlocked: true,
} as const;

function toCustomer(
  u: Prisma.UserGetPayload<{ select: typeof customerSelect }>,
): CustomerDto {
  return {
    id: u.id,
    name: u.name,
    phone: u.phone,
    email: u.email,
    kvkkVersion: u.kvkkVersion,
    kvkkAcceptedAt: u.kvkkAcceptedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    campaignsBlocked: u.campaignsBlocked,
    preferences: {
      campaignPush: u.notifyCampaignPush,
      campaignEmail: u.notifyCampaignEmail,
      campaignSms: u.notifyCampaignSms,
    },
  };
}

const EMAIL_TAKEN = 'Bu e-posta başka bir hesapta kayıtlı';

const INVALID_LOGIN = 'E-posta/telefon ya da şifre hatalı';

@Injectable()
export class AuthService {
  private readonly earningsLimiter = new LoginLimiter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly referral: ReferralService,
  ) {}

  /**
   * Restoran kendi hesabını açar. Restoran hemen müşteri uygulamasında
   * listelenir (kapalı olarak); sahibi "Siparişe aç" deyince sipariş alır.
   */
  async signup(
    input: RestaurantSignupRequest,
  ): Promise<RestaurantAuthResponse> {
    if (input.termsVersion !== TERMS_VERSION)
      throw new ConflictException(TERMS_CHANGED);

    const accountSelect = {
      id: true,
      passwordHash: true,
      restaurantId: true,
    } as const;
    const [byEmail, byPhone] = await Promise.all([
      this.prisma.user.findUnique({
        where: { email: input.email },
        select: accountSelect,
      }),
      this.prisma.user.findUnique({
        where: { phone: input.ownerPhone },
        select: accountSelect,
      }),
    ]);

    // Aynı kişi birden fazla restoran işletebilir: e-posta ya da telefon bir
    // restoran hesabına aitse ve şifre o hesabınkiyse, yeni restoran o hesaba
    // eklenir.
    const ownerAccount = byEmail ?? (byPhone?.restaurantId ? byPhone : null);
    if (ownerAccount) {
      if (
        byEmail &&
        byPhone &&
        byEmail.id !== byPhone.id &&
        (byPhone.restaurantId || byPhone.passwordHash)
      )
        throw new ConflictException(
          'Bu e-posta ve telefon farklı hesaplara kayıtlı. Hesabınızdaki e-posta ve telefonu birlikte yazın.',
        );
      if (
        !ownerAccount.restaurantId ||
        !ownerAccount.passwordHash ||
        !(await verifyPassword(input.password, ownerAccount.passwordHash))
      )
        throw new ConflictException(OWNER_EXISTS);
      const restaurantId = await this.prisma.$transaction((tx) =>
        this.createRestaurant(tx, input, ownerAccount.id),
      );
      return this.issue(ownerAccount.id, restaurantId);
    }

    // Aynı numarayla daha önce sipariş vermiş müşteri hesabı varsa ona bağlanır
    if (byPhone?.passwordHash)
      throw new ConflictException(
        'Bu telefon ÜFF müşteri uygulamasında kayıtlı. Farklı bir cep telefonu yazın.',
      );

    const passwordHash = await hashPassword(input.password);
    const userData = {
      name: input.ownerName,
      email: input.email,
      role: UserRole.RESTAURANT_OWNER,
      passwordHash,
    };

    const { userId, restaurantId } = await this.prisma.$transaction(
      async (tx) => {
        const user = byPhone
          ? await tx.user.update({
              where: { id: byPhone.id },
              data: userData,
              select: { id: true },
            })
          : await tx.user.create({
              data: { ...userData, phone: input.ownerPhone },
              select: { id: true },
            });
        const restaurantId = await this.createRestaurant(tx, input, user.id);
        await tx.user.update({
          where: { id: user.id },
          data: { restaurantId },
        });
        return { userId: user.id, restaurantId };
      },
    );

    return this.issue(userId, restaurantId);
  }

  /** Giriş yapmış restoran sahibi aynı hesaba yeni bir restoran ekler. */
  async addRestaurant(
    auth: RestaurantAuth,
    input: AddRestaurantRequest,
  ): Promise<RestaurantSessionDto> {
    if (input.termsVersion !== TERMS_VERSION)
      throw new ConflictException(TERMS_CHANGED);
    const restaurantId = await this.prisma.$transaction((tx) =>
      this.createRestaurant(tx, input, auth.userId),
    );
    await this.prisma.authSession.update({
      where: { id: auth.sessionId },
      // Restoran değişince kazançlar yeniden kilitlenir
      data: { restaurantId, earningsUnlockedUntil: null },
    });
    return this.session(auth.userId, restaurantId);
  }

  /** Paneldeki açık restoranı değiştirir (yalnızca bu oturum için). */
  async switchRestaurant(
    auth: RestaurantAuth,
    restaurantId: string,
  ): Promise<RestaurantSessionDto> {
    const owned = await this.prisma.restaurant.findFirst({
      where: { id: restaurantId, ...ownedBy(auth.userId) },
      select: { id: true },
    });
    if (!owned)
      throw new ForbiddenException('Bu restorana erişim yetkiniz yok');
    await this.prisma.authSession.update({
      where: { id: auth.sessionId },
      // Restoran değişince kazançlar yeniden kilitlenir
      data: { restaurantId, earningsUnlockedUntil: null },
    });
    return this.session(auth.userId, restaurantId);
  }

  async login(input: RestaurantLoginRequest): Promise<RestaurantAuthResponse> {
    const login = input.login.trim();
    const phone = normalizeTrPhone(login);
    const user = await this.prisma.user.findFirst({
      where: phone ? { phone } : { email: login.toLowerCase() },
      select: { id: true, passwordHash: true, restaurantId: true },
    });
    if (
      !user?.passwordHash ||
      !(await verifyPassword(input.password, user.passwordHash))
    )
      throw new UnauthorizedException(INVALID_LOGIN);
    if (!user.restaurantId)
      throw new UnauthorizedException('Bu hesaba bağlı bir restoran yok');
    const restaurantId = await this.defaultRestaurant(user.id);
    if (!restaurantId)
      throw new UnauthorizedException(
        'Bu restoran hesabı ÜFF yönetimi tarafından kapatıldı',
      );
    return this.issue(user.id, restaurantId);
  }

  /**
   * Giriş yapmış restoran sahibi şifresini değiştirir. Mevcut şifre doğru
   * olmalı. Bu oturum açık kalır, diğer cihazlardaki oturumlar kapanır.
   */
  async changePassword(
    auth: RestaurantAuth,
    input: ChangePasswordRequest,
  ): Promise<{ ok: true }> {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      select: { passwordHash: true },
    });
    if (
      !user?.passwordHash ||
      !(await verifyPassword(input.currentPassword, user.passwordHash))
    )
      throw new BadRequestException('Mevcut şifre hatalı');
    const passwordHash = await hashPassword(input.newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: auth.userId },
        data: { passwordHash },
      }),
      this.prisma.authSession.deleteMany({
        where: { userId: auth.userId, id: { not: auth.sessionId } },
      }),
      // Bekleyen şifre sıfırlama kodları artık geçersiz
      this.prisma.passwordReset.deleteMany({ where: { userId: auth.userId } }),
    ]);
    return { ok: true };
  }

  // ---- Kazançlar kilidi ----

  /**
   * Kazançlar sayfasını panel şifresiyle açar (yalnızca bu oturum ve açık
   * restoran için, EARNINGS_UNLOCK_MS boyunca). 5 hatalı denemede 15 dk kilit.
   */
  async unlockEarnings(
    auth: RestaurantAuth,
    password: string,
  ): Promise<EarningsAccessDto> {
    const wait = this.earningsLimiter.blockedMinutes(auth.userId);
    if (wait)
      throw new HttpException(
        `Çok fazla hatalı deneme. ${wait} dakika sonra tekrar deneyin.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      select: { passwordHash: true },
    });
    if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
      this.earningsLimiter.fail(auth.userId);
      throw new BadRequestException('Şifre hatalı');
    }
    this.earningsLimiter.reset(auth.userId);
    const until = new Date(Date.now() + EARNINGS_UNLOCK_MS);
    await this.prisma.authSession.update({
      where: { id: auth.sessionId },
      data: { earningsUnlockedUntil: until },
    });
    return { unlockedUntil: until.toISOString() };
  }

  async lockEarnings(auth: RestaurantAuth): Promise<EarningsAccessDto> {
    await this.prisma.authSession.update({
      where: { id: auth.sessionId },
      data: { earningsUnlockedUntil: null },
    });
    return { unlockedUntil: null };
  }

  earningsAccess(auth: RestaurantAuth): EarningsAccessDto {
    return {
      unlockedUntil: earningsUnlocked(auth)
        ? auth.earningsUnlockedUntil!.toISOString()
        : null,
    };
  }

  async logout(token: string): Promise<void> {
    await this.prisma.authSession.deleteMany({
      where: { tokenHash: hashToken(token) },
    });
  }

  async session(
    userId: string,
    restaurantId: string,
  ): Promise<RestaurantSessionDto> {
    const [user, current, owned] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true, phone: true },
      }),
      this.prisma.restaurant.findFirst({
        where: { id: restaurantId, ...ownedBy(userId) },
        select: restaurantSessionSelect,
      }),
      this.prisma.restaurant.findMany({
        where: ownedBy(userId),
        select: {
          id: true,
          name: true,
          address: true,
          isOpen: true,
          suspendedAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    if (!user || !current) throw new UnauthorizedException('Oturum geçersiz');
    return toSession(user, current, owned);
  }

  /** Token'ı doğrular; geçersizse null. */
  async verify(
    token: string | undefined | null,
  ): Promise<RestaurantAuth | null> {
    if (!token) return null;
    const s = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        expiresAt: true,
        restaurantId: true,
        earningsUnlockedUntil: true,
        restaurant: { select: { deletedAt: true } },
        user: {
          select: {
            id: true,
            restaurantId: true,
            restaurant: { select: { deletedAt: true } },
          },
        },
      },
    });
    if (!s || s.expiresAt < new Date() || !s.user.restaurantId) return null;
    // Oturumun restoranı (eski oturumlarda: hesabın ilk restoranı)
    const [restaurantId, restaurant] = s.restaurantId
      ? [s.restaurantId, s.restaurant]
      : [s.user.restaurantId, s.user.restaurant];
    if (restaurant && !restaurant.deletedAt)
      return {
        userId: s.user.id,
        restaurantId,
        sessionId: s.id,
        earningsUnlockedUntil: s.earningsUnlockedUntil,
      };
    // Açık restoran silindiyse hesabın diğer restoranlarından birine geç
    const fallback = await this.defaultRestaurant(s.user.id);
    if (!fallback) return null;
    await this.prisma.authSession.update({
      where: { id: s.id },
      data: { restaurantId: fallback, earningsUnlockedUntil: null },
    });
    return { userId: s.user.id, restaurantId: fallback, sessionId: s.id };
  }

  /** Girişte açılacak restoran: hesabın ilk restoranı, silindiyse sıradaki. */
  private async defaultRestaurant(userId: string): Promise<string | null> {
    const owned = await this.prisma.restaurant.findMany({
      where: ownedBy(userId),
      select: {
        id: true,
        staff: { where: { id: userId }, select: { id: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return (owned.find((r) => r.staff.length) ?? owned[0])?.id ?? null;
  }

  private async createRestaurant(
    tx: Prisma.TransactionClient,
    input: NewRestaurantInput,
    ownerId: string,
  ): Promise<string> {
    const city = await tx.city.upsert({
      where: { slug: LAUNCH_CITY.slug },
      create: {
        plateCode: LAUNCH_CITY.plateCode,
        slug: LAUNCH_CITY.slug,
        name: LAUNCH_CITY.name,
        active: true,
      },
      update: {},
      select: { id: true },
    });
    const restaurant = await tx.restaurant.create({
      data: {
        name: input.restaurantName,
        slug: await this.uniqueSlug(input.restaurantName),
        address: input.address,
        phone: input.restaurantPhone ?? null,
        cuisines: input.cuisines ?? [],
        cityId: city.id,
        isOpen: false,
        commissionBps: Math.round(commissionPercent() * 100),
        termsVersion: input.termsVersion,
        termsAcceptedAt: new Date(),
        ownerId,
      },
      select: { id: true },
    });
    return restaurant.id;
  }

  // ---- Müşteri uygulaması ----

  /**
   * Müşteri hesabı açar. Aynı numarayla daha önce şifresiz (misafir) sipariş
   * verilmişse o kayda şifre eklenir, böylece eski siparişler de görünür.
   */
  async customerSignup(
    input: CustomerSignupRequest,
  ): Promise<CustomerAuthResponse> {
    // Eski uygulama sürümleri onay göndermez; onlardan sonra ilk açılışta istenir
    if (input.acceptKvkk === false)
      throw new BadRequestException(
        'Hesap oluşturmak için KVKK Aydınlatma Metni onaylanmalı',
      );
    if (input.acceptKvkk && input.kvkkVersion !== KVKK_VERSION)
      throw new ConflictException(
        'KVKK metni güncellendi. Uygulamayı yeniden açıp yeni metni onaylayın.',
      );
    const kvkk = input.acceptKvkk
      ? { kvkkVersion: KVKK_VERSION, kvkkAcceptedAt: new Date() }
      : {};
    const existing = await this.prisma.user.findUnique({
      where: { phone: input.phone },
      select: { id: true, passwordHash: true },
    });
    if (existing?.passwordHash)
      throw new ConflictException(
        'Bu telefonla kayıtlı bir hesap var, giriş yapın',
      );
    const email = input.email || undefined;
    if (email) await this.assertEmailFree(email, existing?.id);
    const passwordHash = await hashPassword(input.password);
    // Silinmiş bir hesabın numarası / e-postası: kampanyalar kapalı
    const wasDeleted = await wasDeletedBefore(this.prisma, { phone: input.phone, email });
    const returning = wasDeleted ? { campaignsBlocked: true } : {};
    // Davet kodu (isteğe bağlı): geçersizse kayıt olmadan hata verilir
    const referredById = await this.referral.resolveForSignup(input.referralCode, {
      existingUserId: existing?.id,
      returning: wasDeleted,
    });
    const referred = referredById ? { referredById } : {};
    const user = existing
      ? await this.prisma.user.update({
          where: { id: existing.id },
          data: { name: input.name, passwordHash, email, ...kvkk, ...returning, ...referred },
          select: { id: true },
        })
      : await this.prisma.user.create({
          data: {
            phone: input.phone,
            name: input.name,
            email,
            passwordHash,
            ...kvkk,
            ...returning,
            ...referred,
          },
          select: { id: true },
        });
    return this.issueCustomer(user.id);
  }

  async customerLogin(
    input: CustomerLoginRequest,
    client: ClientInfo = {},
  ): Promise<CustomerAuthResponse> {
    const phone = normalizeTrPhone(input.phone);
    const user = phone
      ? await this.prisma.user.findUnique({
          where: { phone },
          select: { id: true, passwordHash: true },
        })
      : null;
    if (!user?.passwordHash)
      throw new UnauthorizedException('Telefon ya da şifre hatalı');

    // Üst üste hatalı denemelerden sonra giriş bir süre kilitlenir
    const since = new Date(Date.now() - LOGIN_LOCK_MINUTES * 60_000);
    const recent = await this.prisma.loginAttempt.findMany({
      where: { userId: user.id, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: LOGIN_MAX_FAILURES,
      select: { success: true },
    });
    if (
      recent.length >= LOGIN_MAX_FAILURES &&
      recent.every((a) => !a.success)
    ) {
      await this.recordLogin(user.id, false, 'Kilitliyken deneme', client);
      throw new HttpException(
        `Çok fazla hatalı deneme yapıldı. Güvenliğin için girişi ${LOGIN_LOCK_MINUTES} dakika kilitledik; "Şifremi unuttum" ile şifreni yenileyebilirsin.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!(await verifyPassword(input.password, user.passwordHash))) {
      await this.recordLogin(user.id, false, 'Şifre hatalı', client);
      throw new UnauthorizedException('Telefon ya da şifre hatalı');
    }
    await this.recordLogin(user.id, true, null, client);
    return this.issueCustomer(user.id);
  }

  private async recordLogin(
    userId: string,
    success: boolean,
    reason: string | null,
    client: ClientInfo,
  ) {
    await this.prisma.loginAttempt.create({
      data: {
        userId,
        success,
        reason,
        ip: client.ip?.replace(/^::ffff:/, '').slice(0, 64) || null,
        device: deviceLabel(client.userAgent)?.slice(0, 80) ?? null,
      },
    });
  }

  /** Son 30 giriş denemesi (en yenisi önce) */
  async loginHistory(userId: string): Promise<LoginAttemptDto[]> {
    const rows = await this.prisma.loginAttempt.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return rows.map((r) => ({
      id: r.id,
      success: r.success,
      reason: r.reason,
      ip: r.ip,
      device: r.device,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  private async assertEmailFree(email: string, userId?: string) {
    const owner = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (owner && owner.id !== userId) throw new ConflictException(EMAIL_TAKEN);
  }

  /** E-posta değişikliği: güvenlik için mevcut şifre istenir */
  async changeCustomerEmail(
    userId: string,
    input: CustomerEmailChangeRequest,
  ): Promise<CustomerDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (
      !user?.passwordHash ||
      !(await verifyPassword(input.password, user.passwordHash))
    )
      throw new BadRequestException('Şifre hatalı');
    await this.assertEmailFree(input.email, userId);
    try {
      return toCustomer(
        await this.prisma.user.update({
          where: { id: userId },
          data: {
            email: input.email,
            ...((await wasDeletedBefore(this.prisma, { email: input.email }))
              ? { campaignsBlocked: true }
              : {}),
          },
          select: customerSelect,
        }),
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      )
        throw new ConflictException(EMAIL_TAKEN);
      throw e;
    }
  }

  /**
   * Müşteri şifresini değiştirir. Bu cihazdaki oturum açık kalır, diğer
   * cihazlardaki oturumlar kapanır.
   */
  async changeCustomerPassword(
    auth: CustomerAuth,
    input: ChangePasswordRequest,
  ): Promise<{ ok: true }> {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      select: { passwordHash: true },
    });
    if (
      !user?.passwordHash ||
      !(await verifyPassword(input.currentPassword, user.passwordHash))
    )
      throw new BadRequestException('Mevcut şifre hatalı');
    const passwordHash = await hashPassword(input.newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: auth.userId },
        data: { passwordHash },
      }),
      this.prisma.authSession.deleteMany({
        where: {
          userId: auth.userId,
          ...(auth.sessionId ? { id: { not: auth.sessionId } } : {}),
        },
      }),
      this.prisma.passwordReset.deleteMany({ where: { userId: auth.userId } }),
    ]);
    return { ok: true };
  }

  async updateCustomerPreferences(
    userId: string,
    prefs: Partial<CustomerPreferences>,
  ): Promise<CustomerDto> {
    return toCustomer(
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          notifyCampaignPush: prefs.campaignPush,
          notifyCampaignEmail: prefs.campaignEmail,
          notifyCampaignSms: prefs.campaignSms,
        },
        select: customerSelect,
      }),
    );
  }

  async customer(userId: string): Promise<CustomerDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: customerSelect,
    });
    if (!user) throw new UnauthorizedException('Oturum geçersiz');
    return toCustomer(user);
  }

  async updateCustomerName(userId: string, name: string): Promise<CustomerDto> {
    return toCustomer(
      await this.prisma.user.update({
        where: { id: userId },
        data: { name },
        select: customerSelect,
      }),
    );
  }

  /** Müşteri güncel KVKK aydınlatma metnini onaylar. */
  async acceptKvkk(userId: string, version: string): Promise<CustomerDto> {
    if (version !== KVKK_VERSION)
      throw new ConflictException(
        'KVKK metni güncellendi. Uygulamayı yeniden açıp yeni metni onaylayın.',
      );
    return toCustomer(
      await this.prisma.user.update({
        where: { id: userId },
        data: { kvkkVersion: KVKK_VERSION, kvkkAcceptedAt: new Date() },
        select: customerSelect,
      }),
    );
  }

  /**
   * Token bir test hesabına mı ait (testOnly restoranları görür)? Geçersiz
   * ya da eski token hata vermez, normal müşteri sayılır.
   */
  async isTester(token: string | undefined | null): Promise<boolean> {
    const auth = await this.verifyCustomer(token);
    if (!auth) return false;
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      select: { isTester: true },
    });
    return !!user?.isTester;
  }

  /** Müşteri token'ını doğrular; geçersizse null. */
  async verifyCustomer(
    token: string | undefined | null,
  ): Promise<CustomerAuth | null> {
    if (!token) return null;
    const s = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, expiresAt: true, userId: true },
    });
    if (!s || s.expiresAt < new Date()) return null;
    return { userId: s.userId, sessionId: s.id };
  }

  private async newSession(
    userId: string,
    restaurantId: string | null = null,
  ): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.authSession.create({
      data: {
        tokenHash: hashToken(token),
        userId,
        restaurantId,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    return token;
  }

  private async issueCustomer(userId: string): Promise<CustomerAuthResponse> {
    const token = await this.newSession(userId);
    return { token, customer: await this.customer(userId) };
  }

  private async issue(
    userId: string,
    restaurantId: string,
  ): Promise<RestaurantAuthResponse> {
    const token = await this.newSession(userId, restaurantId);
    return { token, ...(await this.session(userId, restaurantId)) };
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base = slugify(name);
    for (let i = 1; ; i++) {
      const slug = i === 1 ? base : `${base}-${i}`;
      const taken = await this.prisma.restaurant.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (!taken) return slug;
    }
  }
}
