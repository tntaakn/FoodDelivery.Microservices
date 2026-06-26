import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { OrderOutboxFactory } from './order-outbox.factory';
import { OutboxRelay } from './outbox-relay';
import { RABBIT_CONSUMER_QUEUES, RabbitGateway } from './rabbit.gateway';

/**
 * Messaging infrastructure for order-service:
 *  - `RabbitGateway` — confirm-channel publisher + dead-letter/retry topology for
 *    the queues order-service CONSUMES (cart.checkout, payment.completed).
 *  - `OutboxRelay` — background worker that publishes the transactional outbox.
 *  - `OrderOutboxFactory` — builds the outbox rows handlers enqueue.
 *
 * The old per-target `ClientProxy` publishers are gone: order-service no longer
 * publishes best-effort after commit — it writes to the outbox in the same
 * transaction and the relay does the confirmed publish.
 */
@Module({
  providers: [
    {
      provide: RABBIT_CONSUMER_QUEUES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): string[] => [
        config.get<string>('RABBITMQ_CART_CHECKOUT_QUEUE', QUEUE_NAMES.CART_CHECKOUT),
        config.get<string>('RABBITMQ_PAYMENT_COMPLETED_QUEUE', QUEUE_NAMES.PAYMENT_COMPLETED),
      ],
    },
    RabbitGateway,
    OrderOutboxFactory,
    OutboxRelay,
  ],
  exports: [RabbitGateway, OrderOutboxFactory],
})
export class MessagingModule {}
