import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type CartCheckoutEvent,
  EVENT_PATTERNS,
} from '@food-delivery/shared-events';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { toMessage } from '../../common/util/to-message';
import { RabbitGateway } from './rabbit.gateway';

/**
 * Publishes the checkout event WITH PUBLISHER CONFIRMS (via RabbitGateway): the
 * publish resolves only after the broker durably accepts the message, so the
 * narrow gap the old non-confirm `ClientProxy` left (buffer-write success but the
 * broker dies before persisting) is closed.
 *
 * On failure this throws a 503 and the checkout handler keeps the cart — the user
 * retries without losing it, and no order is silently dropped.
 */
@Injectable()
export class CartEventPublisher {
  private readonly logger = new Logger(CartEventPublisher.name);
  private readonly queue: string;

  constructor(
    private readonly rabbit: RabbitGateway,
    config: ConfigService,
  ) {
    this.queue = config.get<string>(
      'RABBITMQ_CART_CHECKOUT_QUEUE',
      QUEUE_NAMES.CART_CHECKOUT,
    );
  }

  async publishCheckout(event: CartCheckoutEvent): Promise<void> {
    try {
      await this.rabbit.publish(this.queue, EVENT_PATTERNS.CART_CHECKOUT, event);
      this.logger.log(
        `Đã phát ${EVENT_PATTERNS.CART_CHECKOUT} (cart ${event.cartId}, ${event.items.length} món).`,
      );
    } catch (error) {
      this.logger.error(
        `Lỗi phát sự kiện checkout (cart ${event.cartId}): ${toMessage(error)}`,
      );
      throw new ServiceUnavailableException(
        'Hệ thống xử lý đơn đang gián đoạn, vui lòng thử lại.',
      );
    }
  }
}
