import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  KVKK_VERSION,
  LAUNCH_CITY,
  normalizeTrPhone,
  type CustomerAuthResponse,
  type CustomerDto,
  type CustomerLoginRequest,
  type CustomerSignupRequest,
  type RestaurantAuthResponse,
  type RestaurantLoginRequest,
  type RestaurantSessionDto,
  type RestaurantSignupRequest,
} from '@uff/shared';
import { createHash, randomBytes } from 'node:crypto';
import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  summarySelect,
  toSummary,
} from '../restaurants/restaurants.service.js';
import { hashPassword, verifyPassword } from './password.js';
import { commissionPercent, TERMS_VERSION } from './restaurant-terms.js';
import { slugify } from './slug.js';

/** Oturum süresi: 30 gün */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Doğrulanmış panel isteğinin sahibi */
export interface RestaurantAuth {
  userId: string;
  restaurantId: string;
}

/** Doğrulanmış müşteri isteğinin sahibi */
export interface CustomerAuth {
  userId: string;
}

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const ownerSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  passwordHash: true,
  restaurant: {
    select: {
      ...summarySelect,
      commissionBps: true,
      suspendedAt: true,
      suspendReason: true,
      deletedAt: true,
    },
  },
} as const;

type OwnerRow = Prisma.UserGetPayload<{ select: typeof ownerSelect }>;

function toSession(user: OwnerRow): RestaurantSessionDto {
  const {
    commissionBps,
    suspendedAt,
    suspendReason,
    deletedAt: _deleted,
    ...restaurant
  } = user.restaurant!;
  return {
    owner: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    restaurant: toSummary(restaurant),
    commissionPercent: commissionBps === null ? null : commissionBps / 100,
    suspension: suspendedAt
      ? { at: suspendedAt.toISOString(), reason: suspendReason }
      : null,
  };
}

const customerSelect = {
  id: true,
  name: true,
  phone: true,
  kvkkVersion: true,
  kvkkAcceptedAt: true,
} as const;

function toCustomer(u: {
  id: string;
  name: string | null;
  phone: string;
  kvkkVersion: string | null;
  kvkkAcceptedAt: Date | null;
}): CustomerDto {
  return { ...u, kvkkAcceptedAt: u.kvkkAcceptedAt?.toISOString() ?? null };
}

const INVALID_LOGIN = 'E-posta/telefon ya da şifre hatalı';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Restoran kendi hesabını açar. Restoran hemen müşteri uygulamasında
   * listelenir (kapalı olarak); sahibi "Siparişe aç" deyince sipariş alır.
   */
  async signup(
    input: RestaurantSignupRequest,
  ): Promise<RestaurantAuthResponse> {
    if (input.termsVersion !== TERMS_VERSION)
      throw new ConflictException(
        'Şartlar güncellendi. Sayfayı yenileyip yeni şartları okuyun.',
      );

    const [byEmail, byPhone] = await Promise.all([
      this.prisma.user.findUnique({
        where: { email: input.email },
        select: { id: true },
      }),
      this.prisma.user.findUnique({
        where: { phone: input.ownerPhone },
        select: { id: true, passwordHash: true, restaurantId: true },
      }),
    ]);
    if (byEmail)
      throw new ConflictException('Bu e-posta ile kayıtlı bir hesap var');
    // Aynı numarayla daha önce sipariş vermiş müşteri hesabı varsa ona bağlanır
    if (byPhone?.restaurantId)
      throw new ConflictException(
        'Bu telefonla kayıtlı bir restoran hesabı var',
      );
    if (byPhone?.passwordHash)
      throw new ConflictException(
        'Bu telefon ÜFF müşteri uygulamasında kayıtlı. Farklı bir cep telefonu yazın.',
      );

    const city = await this.prisma.city.upsert({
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

    const passwordHash = await hashPassword(input.password);
    const slug = await this.uniqueSlug(input.restaurantName);
    const userData = {
      name: input.ownerName,
      email: input.email,
      role: UserRole.RESTAURANT_OWNER,
      passwordHash,
    };

    const userId = await this.prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          name: input.restaurantName,
          slug,
          address: input.address,
          phone: input.restaurantPhone ?? null,
          cuisines: input.cuisines ?? [],
          cityId: city.id,
          isOpen: false,
          commissionBps: Math.round(commissionPercent() * 100),
          termsVersion: TERMS_VERSION,
          termsAcceptedAt: new Date(),
        },
        select: { id: true },
      });
      const user = byPhone
        ? await tx.user.update({
            where: { id: byPhone.id },
            data: { ...userData, restaurantId: restaurant.id },
            select: { id: true },
          })
        : await tx.user.create({
            data: {
              ...userData,
              phone: input.ownerPhone,
              restaurantId: restaurant.id,
            },
            select: { id: true },
          });
      return user.id;
    });

    return this.issue(userId);
  }

  async login(input: RestaurantLoginRequest): Promise<RestaurantAuthResponse> {
    const login = input.login.trim();
    const phone = normalizeTrPhone(login);
    const user = await this.prisma.user.findFirst({
      where: phone ? { phone } : { email: login.toLowerCase() },
      select: {
        id: true,
        passwordHash: true,
        restaurantId: true,
        restaurant: { select: { deletedAt: true } },
      },
    });
    if (
      !user?.passwordHash ||
      !(await verifyPassword(input.password, user.passwordHash))
    )
      throw new UnauthorizedException(INVALID_LOGIN);
    if (!user.restaurantId)
      throw new UnauthorizedException('Bu hesaba bağlı bir restoran yok');
    if (user.restaurant?.deletedAt)
      throw new UnauthorizedException(
        'Bu restoran hesabı ÜFF yönetimi tarafından kapatıldı',
      );
    return this.issue(user.id);
  }

  async logout(token: string): Promise<void> {
    await this.prisma.authSession.deleteMany({
      where: { tokenHash: hashToken(token) },
    });
  }

  async session(userId: string): Promise<RestaurantSessionDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: ownerSelect,
    });
    if (!user?.restaurant || user.restaurant.deletedAt)
      throw new UnauthorizedException('Oturum geçersiz');
    return toSession(user);
  }

  /** Token'ı doğrular; geçersizse null. */
  async verify(
    token: string | undefined | null,
  ): Promise<RestaurantAuth | null> {
    if (!token) return null;
    const s = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        expiresAt: true,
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
    if (s.user.restaurant?.deletedAt) return null;
    return { userId: s.user.id, restaurantId: s.user.restaurantId };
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
    const passwordHash = await hashPassword(input.password);
    const user = existing
      ? await this.prisma.user.update({
          where: { id: existing.id },
          data: { name: input.name, passwordHash, ...kvkk },
          select: { id: true },
        })
      : await this.prisma.user.create({
          data: {
            phone: input.phone,
            name: input.name,
            passwordHash,
            ...kvkk,
          },
          select: { id: true },
        });
    return this.issueCustomer(user.id);
  }

  async customerLogin(
    input: CustomerLoginRequest,
  ): Promise<CustomerAuthResponse> {
    const phone = normalizeTrPhone(input.phone);
    const user = phone
      ? await this.prisma.user.findUnique({
          where: { phone },
          select: { id: true, passwordHash: true },
        })
      : null;
    if (
      !user?.passwordHash ||
      !(await verifyPassword(input.password, user.passwordHash))
    )
      throw new UnauthorizedException('Telefon ya da şifre hatalı');
    return this.issueCustomer(user.id);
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

  /** Müşteri token'ını doğrular; geçersizse null. */
  async verifyCustomer(
    token: string | undefined | null,
  ): Promise<CustomerAuth | null> {
    if (!token) return null;
    const s = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { expiresAt: true, userId: true },
    });
    if (!s || s.expiresAt < new Date()) return null;
    return { userId: s.userId };
  }

  private async newSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.authSession.create({
      data: {
        tokenHash: hashToken(token),
        userId,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    return token;
  }

  private async issueCustomer(userId: string): Promise<CustomerAuthResponse> {
    const token = await this.newSession(userId);
    return { token, customer: await this.customer(userId) };
  }

  private async issue(userId: string): Promise<RestaurantAuthResponse> {
    const token = await this.newSession(userId);
    return { token, ...(await this.session(userId)) };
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
