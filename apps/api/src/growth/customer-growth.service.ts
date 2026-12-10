import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GAME_MAX_ATTEMPTS,
  GAME_TIME_LIMIT_SECONDS,
  GAME_WIN_POINTS,
  MIN_POINTS_TO_SPEND,
  POINT_VALUE_KURUS,
  maskName,
  pointsToKurus,
  type GameStateDto,
  type ReviewDto,
  type ReviewInput,
  type WalletDto,
} from '@uff/shared';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { GAME_WORDS, normalizeGuess, scramble } from './words.js';

/** Oyun kimliğinden türetilen sabit rastgele sayılar (harf sırası her açılışta aynı kalsın) */
function seeded(seed: string) {
  let state = createHash('sha256').update(seed).digest().readUInt32LE(0) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 1_000_000) / 1_000_000;
  };
}

type GameRow = {
  id: string;
  word: string;
  attempts: number;
  won: boolean | null;
  startedAt: Date;
  finishedAt: Date | null;
};

/** Müşteri: cüzdan, sipariş sonrası bulmaca ve değerlendirme. */
@Injectable()
export class CustomerGrowthService {
  constructor(private readonly prisma: PrismaService) {}

  async wallet(userId: string): Promise<WalletDto> {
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

  private gameState(game: GameRow | null, delivered: boolean): GameStateDto {
    if (!delivered)
      return {
        status: 'UNAVAILABLE',
        message: 'Bulmaca siparişin teslim edilince açılır.',
      };
    if (!game) return { status: 'AVAILABLE' };
    if (game.won !== null)
      return {
        status: game.won ? 'WON' : 'LOST',
        answer: game.word,
        pointsAwarded: game.won ? GAME_WIN_POINTS : 0,
      };
    const secondsLeft = Math.max(
      0,
      GAME_TIME_LIMIT_SECONDS -
        Math.floor((Date.now() - game.startedAt.getTime()) / 1000),
    );
    const hint = GAME_WORDS.find((w) => w.word === game.word)?.hint;
    return {
      status: 'PLAYING',
      letters: scramble(game.word, seeded(game.id)),
      hint,
      length: game.word.length,
      attemptsLeft: GAME_MAX_ATTEMPTS - game.attempts,
      secondsLeft,
    };
  }

  /** Süresi dolan oyunu kaybedilmiş say */
  private async expireIfNeeded(game: GameRow | null): Promise<GameRow | null> {
    if (!game || game.won !== null) return game;
    const elapsed = (Date.now() - game.startedAt.getTime()) / 1000;
    if (elapsed <= GAME_TIME_LIMIT_SECONDS + 3) return game;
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
    return this.gameState(game, order.status === 'DELIVERED');
  }

  async startGame(orderId: string, userId: string): Promise<GameStateDto> {
    const order = await this.ownOrder(orderId, userId);
    if (order.status !== 'DELIVERED')
      throw new BadRequestException('Bulmaca siparişin teslim edilince açılır.');
    if (order.game) return this.game(orderId, userId);
    const pick = GAME_WORDS[Math.floor(Math.random() * GAME_WORDS.length)]!;
    try {
      await this.prisma.orderGame.create({
        data: { orderId, word: pick.word },
      });
    } catch {
      // Aynı anda iki istek: ilk oluşturulan oyun geçerli
    }
    return this.game(orderId, userId);
  }

  async guess(
    orderId: string,
    userId: string,
    guess: string,
  ): Promise<GameStateDto> {
    const order = await this.ownOrder(orderId, userId);
    const game = await this.expireIfNeeded(order.game);
    if (!game) throw new BadRequestException('Önce bulmacayı başlat');
    if (game.won !== null) return this.gameState(game, true);

    const correct = normalizeGuess(guess) === game.word;
    const attempts = game.attempts + 1;
    const finished = correct || attempts >= GAME_MAX_ATTEMPTS;

    const ok = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.orderGame.updateMany({
        where: { id: game.id, won: null, attempts: game.attempts },
        data: {
          attempts,
          ...(finished ? { won: correct, finishedAt: new Date() } : {}),
        },
      });
      if (!count) return false;
      if (correct) {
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
    if (!ok) throw new ConflictException('Tahminin zaten işlendi, sayfayı yenile');
    const state = await this.game(orderId, userId);
    return correct || finished
      ? state
      : { ...state, message: 'Olmadı, bir daha dene!' };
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
