import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { verifyPassword } from '../auth/password.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rememberDeletedIdentity } from './deleted-identity.js';

/** Hesap silindiğinde siparişlerde müşteri adının yerine yazılır */
export const DELETED_CUSTOMER_NAME = 'Silinmiş hesap';

/** Siparişi devam eden müşteri hesabını silemez */
const ACTIVE_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'PREPARING',
  'ON_THE_WAY',
] as const;

/**
 * Müşterinin uygulama içinden hesabını silmesi (App Store ve Google Play
 * şartı). Kayıt fiziksel olarak silinmez, anonimleştirilir:
 * - ad, telefon, e-posta, şifre, KVKK onayı, kart anahtarı, ÜFFpara puanları silinir
 * - oturumlar, adresler, bildirim kayıtları, giriş geçmişi, destek talepleri silinir
 * - ödeme kuruluşunda saklanan kartlar silinir
 * - sipariş kayıtları (tutar, tarih, restoran) mali mevzuat gereği saklanır ama
 *   müşteri adı, telefonu, adresi ve notu silinir
 * Aynı telefonla daha sonra yeni hesap açılabilir, ama telefon ve e-postanın
 * özeti (DeletedIdentity) saklandığı için yeni hesap kampanyalardan yararlanamaz.
 */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
  ) {}

  async deleteCustomer(
    userId: string,
    password: string,
  ): Promise<{ ok: true }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, passwordHash: true, deletedAt: true, phone: true, email: true },
    });
    if (!user || user.deletedAt) return { ok: true };
    if (user.role !== 'CUSTOMER')
      throw new ForbiddenException(
        'Bu hesap bir restorana bağlı. Silmek için ÜFF destek ile iletişime geçin.',
      );
    if (
      !user.passwordHash ||
      !(await verifyPassword(password, user.passwordHash))
    )
      throw new BadRequestException('Şifre hatalı');

    const active = await this.prisma.order.count({
      where: {
        customerId: userId,
        status: { in: [...ACTIVE_STATUSES] },
        paymentStatus: { notIn: ['UNPAID'] },
      },
    });
    if (active > 0)
      throw new ConflictException(
        'Devam eden bir siparişin var. Sipariş tamamlandıktan sonra hesabını silebilirsin.',
      );
    const refundPending = await this.prisma.order.count({
      where: { customerId: userId, paymentStatus: 'REFUND_PENDING' },
    });
    if (refundPending > 0)
      throw new ConflictException(
        'İade tercihi bekleyen bir siparişin var. Önce Siparişlerim’den iade tercihini yap.',
      );

    // Ödeme kuruluşundaki kayıtlı kartlar (hata olsa da silme sürer)
    await this.payments.forgetAllCards(userId);

    await this.prisma.$transaction([
      rememberDeletedIdentity(this.prisma, { phone: user.phone, email: user.email }),
      this.prisma.order.updateMany({
        where: { customerId: userId },
        data: {
          customerName: DELETED_CUSTOMER_NAME,
          customerPhone: '',
          deliveryAddress: '-',
          note: null,
        },
      }),
      this.prisma.customerBlock.updateMany({
        where: { customerId: userId },
        data: { customerName: DELETED_CUSTOMER_NAME, customerPhone: '' },
      }),
      this.prisma.review.updateMany({
        where: { customerId: userId },
        data: { comment: null },
      }),
      this.prisma.authSession.deleteMany({ where: { userId } }),
      this.prisma.customerAddress.deleteMany({ where: { userId } }),
      this.prisma.pushToken.deleteMany({ where: { userId } }),
      this.prisma.passwordReset.deleteMany({ where: { userId } }),
      this.prisma.loginAttempt.deleteMany({ where: { userId } }),
      this.prisma.supportTicket.deleteMany({ where: { userId } }),
      this.prisma.phoneChange.deleteMany({ where: { userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          // Telefon benzersiz; aynı numarayla yeniden kayıt olunabilsin
          phone: `silindi-${userId}`,
          name: null,
          email: null,
          passwordHash: null,
          kvkkVersion: null,
          kvkkAcceptedAt: null,
          iyzicoCardUserKey: null,
          notifyCampaignPush: false,
          notifyCampaignEmail: false,
          notifyCampaignSms: false,
          pointsBalance: 0,
          isTester: false,
          deletedAt: new Date(),
        },
      }),
    ]);
    this.logger.log(`Müşteri hesabı silindi (anonimleştirildi): ${userId}`);
    return { ok: true };
  }
}
