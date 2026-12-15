import { Injectable, Logger } from '@nestjs/common';

/**
 * SMS gönderimi (Netgsm OTP servisi). Ortam değişkenleri:
 *   NETGSM_USERNAME, NETGSM_PASSWORD: Netgsm API kullanıcı bilgileri
 *   NETGSM_HEADER: onaylı mesaj başlığı (gönderici adı), ör. "UFF"
 * Tanımlı değilse SMS kapalıdır; şifre sıfırlama kodu yönetim panelinde görünür.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  get configured(): boolean {
    return !!(
      process.env.NETGSM_USERNAME?.trim() &&
      process.env.NETGSM_PASSWORD?.trim() &&
      process.env.NETGSM_HEADER?.trim()
    );
  }

  /** Tek kullanımlık kod SMS'i. true: gönderildi. */
  async sendOtp(phone: string, text: string): Promise<boolean> {
    if (!this.configured) return false;
    const user = process.env.NETGSM_USERNAME!.trim();
    const pass = process.env.NETGSM_PASSWORD!.trim();
    try {
      const res = await fetch('https://api.netgsm.com.tr/sms/rest/v2/otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`,
        },
        body: JSON.stringify({
          msgheader: process.env.NETGSM_HEADER!.trim(),
          msg: text,
          // Netgsm numarayı başında 0 olmadan bekler: 5XXXXXXXXX
          no: phone.replace(/^0/, ''),
        }),
      });
      const body = (await res.json().catch(() => null)) as { code?: string } | null;
      if (res.ok && body?.code === '00') return true;
      this.logger.warn(`SMS gönderilemedi: HTTP ${res.status}, kod ${body?.code ?? '-'}`);
      return false;
    } catch (e) {
      this.logger.warn(`SMS gönderilemedi: ${String(e)}`);
      return false;
    }
  }
}
