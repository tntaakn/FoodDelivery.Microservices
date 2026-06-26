import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { RABBIT_CONSUMER_QUEUES, RabbitGateway } from './rabbit.gateway';

/**
 * Messaging for chat-service — consumer only. The gateway owns the dead-letter +
 * delayed-retry topology for `chat_lifecycle_queue` (delivery.assigned /
 * order.closed) and routes failed deliveries to it.
 */
@Module({
  providers: [
    {
      provide: RABBIT_CONSUMER_QUEUES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): string[] => [
        config.get<string>('RABBITMQ_CHAT_LIFECYCLE_QUEUE', QUEUE_NAMES.CHAT_LIFECYCLE),
      ],
    },
    RabbitGateway,
  ],
  exports: [RabbitGateway],
})
export class MessagingModule {}
