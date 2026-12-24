import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GAME_WIN_POINTS,
  MIN_POINTS_TO_SPEND,
  POINT_VALUE_KURUS,
  maskName,
  pointsToKurus,
  type GameMoveRequest,
  type GameStateDto,
  type GameType,
  type ReviewDto,
  type ReviewInput,
  type PointsDto,
} from '@uff/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  applyMove,
  gameView,
  GameMoveError,
  newGame,
  randomGameType,
  timeLimit,
  type GameRow,
} from './games.js';

/** Müşteri: ÜFFpara puanları, sipariş sonrası oyun ve değerlendirme. */
@Injectable()
export class CustomerGrowthService {
  constructor(private readonly prisma: PrismaService) {}

  async points(userId: string): Promise<PointsDto> {
    const [user, entries] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { pointsBalance: true },
      }),
      this.prisma.pointTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    const balance = user?.pointsBalance ?? 0;
    return {
      balance,
      balanceValue: pointsToKurus(balance),
      minToSpend: MIN_POINTS_TO_SPEND,
      pointValue: POINT_VALUE_KURUS,
      canSpend: balance >= MIN_POINTS_TO_SPEND,
      entries: entries.map((e) => ({
        id: e.id,
        amount: e.amount,
        reason: e.reason,
        orderId: e.orderId,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  private async ownOrder(orderId: string, userId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        status: true,
        customerId: true,
        restaurantId: true,
        game: true,
      },
    });
    if (!order || order.customerId !== userId)
      throw new NotFoundException('Sipariş bulunamadı');
    return order;
  }

  private view(game: GameRow | null, delivered: boolean): GameStateDto {
    if (!delivered)
      return {
        status: 'UNAVAILABLE',
        message: 'Oyun hakkın siparişin teslim edilince açılır.',
      };
    if (!game) return { status: 'AVAILABLE' };
    const state = gameView(game);
    return game.won ? { ...state, pointsAwarded: GAME_WIN_POINTS } : state;
  }

  /** Süresi dolan oyunu kaybedilmiş say */
  private async expireIfNeeded(game: GameRow | null): Promise<GameRow | null> {
    if (!game || game.won !== null) return game;
    const elapsed = (Date.now() - game.startedAt.getTime()) / 1000;
    if (elapsed <= timeLimit(game) + 3) return game;
    const { count } = await this.prisma.orderGame.updateMany({
      where: { id: game.id, won: null },
      data: { won: false, finishedAt: new Date() },
    });
    return count
      ? { ...game, won: false, finishedAt: new Date() }
      : await this.prisma.orderGame.findUnique({ where: { id: game.id } });
  }

  async game(orderId: string, userId: string): Promise<GameStateDto> {
    const order = await this.ownOrder(orderId, userId);
    const game = await this.expireIfNeeded(order.game);
    return this.view(game, order.status === 'DELIVERED');
  }

  /**
   * Oyunu başlatır (sipariş başına 1 hak). Yeni uygulama random=true gönderir:
   * oyun tipi rastgele seçilir (son oynadıklarından farklı olmaya çalışır).
   * Eski uygulama yalnızca kelime bulmacasını bildiği için WORD açılır.
   */
  async startGame(orderId: string, userId: string, random = false): Promise<GameStateDto> {
    const order = await this.ownOrder(orderId, userId);
    if (order.status !== 'DELIVERED')
      throw new BadRequestException('Oyun hakkın siparişin teslim edilince açılır.');
    if (order.game) return this.game(orderId, userId);
    let type: GameType = 'WORD';
    if (random) {
      const recent = await this.prisma.orderGame.findMany({
        where: { order: { customerId: userId } },
        orderBy: { startedAt: 'desc' },
        take: 3,
        select: { type: true },
      });
      type = randomGameType(recent.map((r) => r.type));
    }
    const { word, data } = newGame(type);
    try {
      await this.prisma.orderGame.create({
        data: {
          orderId,
          type,
          word,
          data: data === null ? Prisma.DbNull : (data as Prisma.InputJsonValue),
        },
      });
    } catch {
      // Aynı anda iki istek: ilk oluşturulan oyun geçerli
    }
    return this.game(orderId, userId);
  }

  /** Eski uygulama: kelime tahmini */
  guess(orderId: string, userId: string, guess: string) {
    return this.move(orderId, userId, { guess });
  }

  async move(orderId: string, userId: string, input: GameMoveRequest): Promise<GameStateDto> {
    const order = await this.ownOrder(orderId, userId);
    const game = await this.expireIfNeeded(order.game);
    if (!game) throw new BadRequestException('Önce oyunu başlat');
    if (game.won !== null) return this.view(game, true);

    let result;
    try {
      result = applyMove(game, input);
    } catch (e) {
      if (e instanceof GameMoveError) throw new BadRequestException(e.message);
      throw e;
    }
    const won = result.won === true;
    const ok = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.orderGame.updateMany({
        where: { id: game.id, won: null, attempts: game.attempts },
        data: {
          attempts: result.attempts,
          data: result.data === null ? Prisma.DbNull : (result.data as Prisma.InputJsonValue),
          ...(result.won !== null ? { won: result.won, finishedAt: new Date() } : {}),
        },
      });
      if (!count) return false;
      if (won) {
        await tx.user.update({
          where: { id: userId },
          data: { pointsBalance: { increment: GAME_WIN_POINTS } },
        });
        await tx.pointTransaction.create({
          data: {
            userId,
            amount: GAME_WIN_POINTS,
            reason: 'GAME_WIN',
            orderId,
          },
        });
      }
      return true;
    });
    if (!ok) throw new ConflictException('Hamlen zaten işlendi, sayfayı yenile');
    const state = await this.game(orderId, userId);
    return result.message && state.status === 'PLAYING'
      ? { ...state, message: result.message }
      : state;
  }

  async review(
    orderId: string,
    userId: string,
    input: ReviewInput,
  ): Promise<ReviewDto> {
    const order = await this.ownOrder(orderId, userId);
    if (order.status !== 'DELIVERED')
      throw new BadRequestException(
        'Siparişi teslim aldıktan sonra puanlayabilirsin',
      );
    const data = {
      restaurantRating: input.restaurantRating,
      orderRating: input.orderRating,
      comment: input.comment ?? null,
    };
    const review = await this.prisma.review.upsert({
      where: { orderId },
      create: {
        ...data,
        orderId,
        restaurantId: order.restaurantId,
        customerId: userId,
      },
      update: data,
      include: { customer: { select: { name: true } } },
    });
    return reviewToDto(review);
  }

  async myReview(orderId: string, userId: string): Promise<ReviewDto | null> {
    await this.ownOrder(orderId, userId);
    const review = await this.prisma.review.findUnique({
      where: { orderId },
      include: { customer: { select: { name: true } } },
    });
    return review ? reviewToDto(review) : null;
  }
}

export function reviewToDto(r: {
  id: string;
  orderId: string;
  restaurantRating: number;
  orderRating: number;
  comment: string | null;
  reply: string | null;
  repliedAt: Date | null;
  createdAt: Date;
  customer: { name: string | null };
  order?: { code: string; items: { name: string; quantity: number }[] };
}): ReviewDto {
  return {
    id: r.id,
    orderId: r.orderId,
    restaurantRating: r.restaurantRating,
    orderRating: r.orderRating,
    comment: r.comment,
    reply: r.reply,
    repliedAt: r.repliedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    customerName: maskName(r.customer.name),
    ...(r.order
      ? {
          orderCode: r.order.code,
          orderItems: r.order.items.map((i) => `${i.quantity}× ${i.name}`),
        }
      : {}),
  };
}
