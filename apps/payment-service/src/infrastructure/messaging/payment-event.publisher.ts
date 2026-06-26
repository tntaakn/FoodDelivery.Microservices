import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EVENT_PATTERNS,
  type PaymentCompletedEvent,
} from '@food-delivery/shared-events';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { toMessage } from '../../common/util/to-message';
import { RabbitGateway } from './rabbit.gateway';

/**
 * Publishes PaymentCompletedEvent WITH PUBLISHER CONFIRMS (via RabbitGateway): a
 * successful publish means the broker durably accepted the event, not merely that
 * it was buffered. VNPay retries its IPN, so on a publish failure we surface an
 * error and let VNPay re-deliver — the event is never silently lost.
 */
@Injectable()
export class PaymentEventPublisher {
  private readonly logger = new Logger(PaymentEventPublisher.name);
  private readonly queue: string;

  constructor(
    private readonly rabbit: RabbitGateway,
    config: ConfigService,
  ) {
    this.queue = config.get<string>(
      'RABBITMQ_PAYMENT_COMPLETED_QUEUE',
      QUEUE_NAMES.PAYMENT_COMPLETED,
    );
  }

  async publishPaymentCompleted(event: PaymentCompletedEvent): Promise<void> {
    try {
      await this.rabbit.publish(this.queue, EVENT_PATTERNS.PAYMENT_COMPLETED, event);
      this.logger.log(
        `Đã phát ${EVENT_PATTERNS.PAYMENT_COMPLETED} cho đơn ${event.orderId}.`,
      );
    } catch (error) {
      this.logger.error(
        `Lỗi phát payment.completed (order ${event.orderId}): ${toMessage(error)}`,
      );
      throw new ServiceUnavailableException(
        'Hệ thống xử lý đơn đang gián đoạn, vui lòng thử lại.',
      );
    }
  }
}
