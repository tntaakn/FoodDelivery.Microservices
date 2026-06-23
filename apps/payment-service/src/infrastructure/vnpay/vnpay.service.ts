import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PaymentCompletedEvent } from '@food-delivery/shared-events';

export interface CreateVnpayUrlInput {
  orderId: string;
  amountMinor: number;
  customerIp?: string;
}

export interface VerifiedVnpayIpn {
  ok: true;
  completed: boolean;
  event?: PaymentCompletedEvent;
}

export interface InvalidVnpayIpn {
  ok: false;
  rspCode: '97' | '99';
  message: string;
}

export type VnpayIpnVerification = VerifiedVnpayIpn | InvalidVnpayIpn;

@Injectable()
export class VnpayService {
  private readonly tmnCode: string;
  private readonly hashSecret: string;
  private readonly paymentUrl: string;
  private readonly returnUrl: string;
  private readonly expireMinutes: number;

  constructor(config: ConfigService) {
    this.tmnCode = config.getOrThrow<string>('VNPAY_TMN_CODE');
    this.hashSecret = config.getOrThrow<string>('VNPAY_HASH_SECRET');
    this.paymentUrl = config.getOrThrow<string>('VNPAY_URL');
    this.returnUrl = config.getOrThrow<string>('VNPAY_RETURN_URL');
    this.expireMinutes = Number.parseInt(
      config.get<string>('VNPAY_EXPIRE_MINUTES', '15'),
      10,
    );
  }

  createPaymentUrl(input: CreateVnpayUrlInput): string {
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + (Number.isFinite(this.expireMinutes) ? this.expireMinutes : 15) * 60_000,
    );
    const params: Record<string, string> = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: this.tmnCode,
      vnp_Amount: String(input.amountMinor * 100),
      vnp_CurrCode: 'VND',
      vnp_TxnRef: input.orderId,
      vnp_OrderInfo: `Thanh toan don hang ${input.orderId}`,
      vnp_OrderType: 'other',
      vnp_Locale: 'vn',
      vnp_ReturnUrl: this.returnUrl,
      vnp_IpAddr: input.customerIp ?? '127.0.0.1',
      vnp_CreateDate: formatVnpayDate(now),
      vnp_ExpireDate: formatVnpayDate(expiresAt),
    };

    const signedParams = {
      ...params,
      vnp_SecureHash: this.sign(params),
    };
    return `${this.paymentUrl}?${toSortedQuery(signedParams)}`;
  }

  verifyIpn(params: Record<string, unknown>): VnpayIpnVerification {
    if (!this.verifySignature(params)) {
      return { ok: false, rspCode: '97', message: 'Invalid signature' };
    }

    const orderId = stringValue(params.vnp_TxnRef);
    const providerTransactionId = stringValue(params.vnp_TransactionNo);
    const rawAmount = stringValue(params.vnp_Amount);
    const amount = Number.parseInt(rawAmount ?? '', 10);
    if (
      !orderId ||
      !providerTransactionId ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount % 100 !== 0
    ) {
      return { ok: false, rspCode: '99', message: 'Invalid input data' };
    }

    const completed =
      stringValue(params.vnp_ResponseCode) === '00' &&
      stringValue(params.vnp_TransactionStatus) === '00';

    if (!completed) {
      return { ok: true, completed: false };
    }

    return {
      ok: true,
      completed: true,
      event: {
        eventId: randomUUID(),
        orderId,
        provider: 'VNPAY',
        amountMinor: amount / 100,
        providerTransactionId,
        bankCode: stringValue(params.vnp_BankCode),
        paidAt: parseVnpayDate(stringValue(params.vnp_PayDate)),
        occurredAt: new Date().toISOString(),
      },
    };
  }

  verifySignature(params: Record<string, unknown>): boolean {
    const received = stringValue(params.vnp_SecureHash);
    if (!received) return false;
    const expected = this.sign(stripHashParams(params));
    return timingSafeEqualString(received.toLowerCase(), expected.toLowerCase());
  }

  private sign(params: Record<string, unknown>): string {
    return createHmac('sha512', this.hashSecret)
      .update(toSortedQuery(params), 'utf8')
      .digest('hex');
  }
}

function stripHashParams(params: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...params };
  delete copy.vnp_SecureHash;
  delete copy.vnp_SecureHashType;
  return copy;
}

function toSortedQuery(params: Record<string, unknown>): string {
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && String(value) !== '')
    .map(([key, value]) => [key, String(value)])
    .sort(([a], [b]) => a.localeCompare(b));
  return new URLSearchParams(entries).toString();
}

function stringValue(value: unknown): string | undefined {
  if (Array.isArray(value)) return stringValue(value[0]);
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function timingSafeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

function formatVnpayDate(date: Date): string {
  const vietnamTime = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const yyyy = vietnamTime.getUTCFullYear();
  const mm = pad(vietnamTime.getUTCMonth() + 1);
  const dd = pad(vietnamTime.getUTCDate());
  const hh = pad(vietnamTime.getUTCHours());
  const mi = pad(vietnamTime.getUTCMinutes());
  const ss = pad(vietnamTime.getUTCSeconds());
  return `${yyyy}${mm}${dd}${hh}${mi}${ss}`;
}

function parseVnpayDate(value: string | undefined): string | undefined {
  if (!value || !/^\d{14}$/.test(value)) return undefined;
  const year = Number.parseInt(value.slice(0, 4), 10);
  const month = Number.parseInt(value.slice(4, 6), 10) - 1;
  const day = Number.parseInt(value.slice(6, 8), 10);
  const hour = Number.parseInt(value.slice(8, 10), 10);
  const minute = Number.parseInt(value.slice(10, 12), 10);
  const second = Number.parseInt(value.slice(12, 14), 10);
  return new Date(Date.UTC(year, month, day, hour - 7, minute, second)).toISOString();
}

function pad(value: number): string {
  return value.toString().padStart(2, '0');
}
