import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { RABBIT_CONSUMER_QUEUES, RabbitGateway } from './rabbit.gateway';

/**
 * Messaging for user-profile-service — consumer only. The gateway owns the
 * dead-letter + delayed-retry topology for `user_profile_queue` (order.created /
 * order.status.changed) and routes failed deliveries to it.
 */
@Module({
  providers: [
    {
      provide: RABBIT_CONSUMER_QUEUES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): string[] => [
        config.get<string>('RABBITMQ_USER_PROFILE_QUEUE', QUEUE_NAMES.USER_PROFILE),
      ],
    },
    RabbitGateway,
  ],
  exports: [RabbitGateway],
})
export class MessagingModule {}
