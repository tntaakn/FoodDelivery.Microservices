import { randomUUID } from 'node:crypto';
import { Body, Controller, NotFoundException, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentEventPublisher } from '../../../infrastructure/messaging/payment-event.publisher';
import { FakeCompletePaymentDto } from './fake-complete-payment.dto';

/**
 * TEST-ONLY (load testing). Publishes a PaymentCompletedEvent for an order
 * WITHOUT going through VNPay, so the full order state machine + the
 * payment_completed / chat_lifecycle / user_profile consumers can be driven under
 * load. See docs/adr/0002.
 *
 * Gated by PAYMENT_FAKE_MODE (default OFF). When OFF the route 404s — it is
 * indistinguishable from not existing, so a forgotten deploy fails closed.
 *
 * Reachable through the public gateway proxy at POST /api/v1/payments/fake-complete.
 */
@Controller('payments')
export class FakeCompletePaymentController {
  private readonly enabled: boolean;

  constructor(
    private readonly publisher: PaymentEventPublisher,
    config: ConfigService,
  ) {
    this.enabled = config.get<string>('PAYMENT_FAKE_MODE', 'false') === 'true';
  }

  @Post('fake-complete')
  async fakeComplete(@Body() dto: FakeCompletePaymentDto): Promise<{ ok: true }> {
    if (!this.enabled) {
      throw new NotFoundException();
    }

    const now = new Date().toISOString();
    await this.publisher.publishPaymentCompleted({
      eventId: randomUUID(),
      orderId: dto.orderId,
      provider: 'VNPAY',
      amountMinor: dto.amountMinor,
      providerTransactionId: `FAKE-${randomUUID()}`,
      paidAt: now,
      occurredAt: now,
    });

    return { ok: true };
  }
}
