import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  MAX_SAVED_ADDRESSES,
  SUPPORT_CATEGORY_LABELS_TR,
  type AddressDto,
  type AddressInput,
  type SupportCategory,
  type SupportStatus,
  type SupportTicketDto,
  type SupportTicketInput,
} from '@uff/shared';
import { randomInt } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PushService } from './push.service.js';

const toAddress = (a: { id: string; label: string; area: string; address: string }): AddressDto => ({
  id: a.id,
  label: a.label,
  area: a.area,
  address: a.address,
});

const ticketInclude = {
  order: { select: { id: true, code: true, restaurant: { select: { name: true } } } },
  user: { select: { id: true, name: true, phone: true } },
} as const;

type TicketRow = Prisma.SupportTicketGetPayload<{ include: typeof ticketInclude }>;

export function ticketToDto(t: TicketRow, forAdmin = false): SupportTicketDto {
  return {
    id: t.id,
    code: t.code,
    category: (t.category in SUPPORT_CATEGORY_LABELS_TR ? t.category : 'OTHER') as SupportCategory,
    status: t.status as SupportStatus,
    message: t.message,
    reply: t.reply,
    repliedAt: t.repliedAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
    order: t.order
      ? { id: t.order.id, code: t.order.code, restaurantName: t.order.restaurant.name }
      : null,
    ...(forAdmin ? { customer: t.user } : {}),
  };
}

/** Müşteri: kayıtlı adresler ve yardım merkezi */
@Injectable()
export class CustomerPlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  // ---- Adresler ----

  async addresses(userId: string): Promise<AddressDto[]> {
    const rows = await this.prisma.customerAddress.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map(toAddress);
  }

  async addAddress(userId: string, input: AddressInput): Promise<AddressDto> {
    // Aynı adres tekrar eklenirse yenisi açılmaz, en üste çıkar
    const same = await this.prisma.customerAddress.findFirst({
      where: { userId, area: input.area, address: input.address },
    });
    if (same)
      return toAddress(
        await this.prisma.customerAddress.update({
          where: { id: same.id },
          data: { label: input.label },
        }),
      );
    const count = await this.prisma.customerAddress.count({ where: { userId } });
    if (count >= MAX_SAVED_ADDRESSES)
      throw new BadRequestException(
        `En fazla ${MAX_SAVED_ADDRESSES} adres kaydedebilirsin. Kullanmadığın bir adresi sil.`,
      );
    return toAddress(await this.prisma.customerAddress.create({ data: { ...input, userId } }));
  }

  async updateAddress(userId: string, id: string, input: AddressInput): Promise<AddressDto> {
    await this.ownAddress(userId, id);
    return toAddress(await this.prisma.customerAddress.update({ where: { id }, data: input }));
  }

  async deleteAddress(userId: string, id: string) {
    await this.ownAddress(userId, id);
    await this.prisma.customerAddress.delete({ where: { id } });
    return { id };
  }

  /** Sipariş verilen adres en üste çıksın */
  async touchAddress(userId: string, id: string) {
    await this.prisma.customerAddress.updateMany({
      where: { id, userId },
      data: { updatedAt: new Date() },
    });
  }

  private async ownAddress(userId: string, id: string) {
    const a = await this.prisma.customerAddress.findFirst({ where: { id, userId }, select: { id: true } });
    if (!a) throw new NotFoundException('Adres bulunamadı');
  }

  // ---- Yardım merkezi ----

  async tickets(userId: string): Promise<SupportTicketDto[]> {
    const rows = await this.prisma.supportTicket.findMany({
      where: { userId },
      include: ticketInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((t) => ticketToDto(t));
  }

  async createTicket(userId: string, input: SupportTicketInput): Promise<SupportTicketDto> {
    if (input.orderId) {
      const order = await this.prisma.order.findUnique({
        where: { id: input.orderId },
        select: { customerId: true },
      });
      if (!order || order.customerId !== userId) throw new NotFoundException('Sipariş bulunamadı');
    }
    const open = await this.prisma.supportTicket.count({
      where: { userId, status: 'OPEN', createdAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) } },
    });
    if (open >= 5)
      throw new BadRequestException('Yanıt bekleyen çok talebin var. Ekibimiz en kısa sürede dönecek.');
    for (let attempt = 0; ; attempt++) {
      try {
        const row = await this.prisma.supportTicket.create({
          data: {
            code: `D${randomInt(100000, 1000000)}`,
            userId,
            orderId: input.orderId ?? null,
            category: input.category,
            message: input.message,
          },
          include: ticketInclude,
        });
        return ticketToDto(row);
      } catch (e) {
        const clash = e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
        if (!clash || attempt > 3) throw e;
      }
    }
  }

  // ---- Yönetim paneli ----

  async adminTickets(status: SupportStatus | 'ALL'): Promise<SupportTicketDto[]> {
    const rows = await this.prisma.supportTicket.findMany({
      where: status === 'ALL' ? {} : { status },
      include: ticketInclude,
      orderBy: { createdAt: status === 'OPEN' ? 'asc' : 'desc' },
      take: 200,
    });
    return rows.map((t) => ticketToDto(t, true));
  }

  async openTicketCount() {
    return this.prisma.supportTicket.count({ where: { status: 'OPEN' } });
  }

  async reply(id: string, reply: string): Promise<SupportTicketDto> {
    const found = await this.prisma.supportTicket.findUnique({ where: { id }, select: { userId: true, code: true } });
    if (!found) throw new NotFoundException('Talep bulunamadı');
    const row = await this.prisma.supportTicket.update({
      where: { id },
      data: { reply, repliedAt: new Date(), status: 'ANSWERED' },
      include: ticketInclude,
    });
    this.push.fire(
      this.push.toUsers([found.userId], {
        title: '💬 ÜFF Destek yanıtladı',
        body: reply.length > 120 ? `${reply.slice(0, 117)}…` : reply,
        data: { type: 'support', ticketId: id },
      }),
    );
    return ticketToDto(row, true);
  }

  async close(id: string): Promise<SupportTicketDto> {
    const found = await this.prisma.supportTicket.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw new NotFoundException('Talep bulunamadı');
    return ticketToDto(
      await this.prisma.supportTicket.update({
        where: { id },
        data: { status: 'CLOSED' },
        include: ticketInclude,
      }),
      true,
    );
  }
}
