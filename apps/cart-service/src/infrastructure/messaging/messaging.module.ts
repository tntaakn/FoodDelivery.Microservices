import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { CartEventPublisher } from './cart-event.publisher';
import { RABBIT_CONSUMER_QUEUES, RabbitGateway } from './rabbit.gateway';

/**
 * Messaging infrastructure for cart-service:
 *  - `RabbitGateway` — confirm-channel publisher (checkout) + the dead-letter/
 *    retry topology for the queue cart-service now CONSUMES (menu.item.updated).
 *  - `CartEventPublisher` — emits CartCheckoutEvent with publisher confirms.
 *
 * Replaces the old non-confirm `ClientProxy`.
 */
@Module({
  providers: [
    {
      provide: RABBIT_CONSUMER_QUEUES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): string[] => [
        config.get<string>('RABBITMQ_MENU_ITEM_UPDATED_QUEUE', QUEUE_NAMES.MENU_ITEM_UPDATED),
      ],
    },
    RabbitGateway,
    CartEventPublisher,
  ],
  exports: [RabbitGateway, CartEventPublisher],
})
export class MessagingModule {}
