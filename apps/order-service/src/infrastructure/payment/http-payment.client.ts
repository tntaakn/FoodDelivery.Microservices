import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type CreateVnpayPaymentInput,
  type CreateVnpayPaymentResult,
  PaymentClient,
} from '../../domain/payment/payment.client';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';

@Injectable()
export class HttpPaymentClient extends PaymentClient {
  private readonly baseUrl: string;
  private readonly internalApiKey: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    super();
    this.baseUrl = config.getOrThrow<string>('PAYMENT_SERVICE_URL').replace(/\/+$/, '');
    this.internalApiKey = config.getOrThrow<string>('PAYMENT_INTERNAL_API_KEY');
    this.timeoutMs = parseIntEnv(config.get<string>('PAYMENT_HTTP_TIMEOUT_MS'), 5000);
  }

  async createVnpayPayment(
    input: CreateVnpayPaymentInput,
  ): Promise<CreateVnpayPaymentResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}/api/v1/payments/vnpay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-api-key': this.internalApiKey,
        },
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      const payload = await readJson(res);
      if (!res.ok) {
        throw new Error(messageOf(payload) ?? `payment-service returned ${res.status}`);
      }
      if (!isCreatePaymentResult(payload)) {
        throw new Error('payment-service returned an invalid payment URL payload');
      }
      return payload;
    } catch (error) {
      throw new ServiceUnavailableException(
        `Không khởi tạo được thanh toán VNPay: ${toMessage(error)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function messageOf(payload: unknown): string | undefined {
  if (typeof payload !== 'object' || payload === null || !('message' in payload)) {
    return undefined;
  }
  return String((payload as { message: unknown }).message);
}

function isCreatePaymentResult(payload: unknown): payload is CreateVnpayPaymentResult {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'paymentUrl' in payload &&
    typeof (payload as { paymentUrl: unknown }).paymentUrl === 'string'
  );
}
