import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProxy } from '@nestjs/microservices';
import {
  type CartCheckoutEvent,
  EVENT_PATTERNS,
} from '@food-delivery/shared-events';
import { lastValueFrom, timeout } from 'rxjs';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';
import { CART_EVENT_CLIENT } from './messaging.constants';

/**
 * Publishes cart events to RabbitMQ. The broker connection is managed by
 * amqp-connection-manager (under @nestjs/microservices), which reconnects in the
 * background — so a broker blip never crashes the process.
 *
 * DELIVERY GUARANTEE (be precise): Nest's RMQ ClientProxy uses a plain
 * (non-confirm) channel, so a resolved `emit` means the message was handed to the
 * local channel buffer — NOT that the broker has durably accepted it. We bound
 * the wait with a timeout so a down/parked broker fails fast (→ 503, cart kept)
 * instead of hanging. The narrow remaining gap (broker dies after buffer-write
 * but before persisting) would need a confirm channel or a transactional outbox;
 * that's a documented future hardening, deferred for this phase.
 */
@Injectable()
export class CartEventPublisher implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(CartEventPublisher.name);
  private readonly publishTimeoutMs: number;

  constructor(
    @Inject(CART_EVENT_CLIENT) private readonly client: ClientProxy,
    config: ConfigService,
  ) {
    this.publishTimeoutMs = parseIntEnv(
      config.get<string>('RABBITMQ_PUBLISH_TIMEOUT_MS'),
      5000,
    );
  }

  async onModuleInit(): Promise<void> {
    // Best-effort eager connect so the first checkout isn't slowed by the AMQP
    // handshake. Non-fatal on failure: the client reconnects on its own.
    try {
      await this.client.connect();
      this.logger.log('Connected to RabbitMQ (cart checkout publisher).');
    } catch (error) {
      this.logger.warn(`RabbitMQ chưa sẵn sàng lúc khởi động: ${toMessage(error)}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }

  /**
   * Emit the checkout event, bounded by a timeout. We `await` it so a publish
   * failure (or a parked publish against a down broker) surfaces HERE as a 503 —
   * letting the caller keep the cart for a retry rather than clearing it blindly.
   */
  async publishCheckout(event: CartCheckoutEvent): Promise<void> {
    try {
      await lastValueFrom(
        this.client
          .emit(EVENT_PATTERNS.CART_CHECKOUT, event)
          .pipe(timeout(this.publishTimeoutMs)),
      );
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
