import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import {
  ORDER_CHAT_EVENT_CLIENT,
  ORDER_PROFILE_EVENT_CLIENT,
} from './messaging.constants';
import { OrderChatEventPublisher } from './order-chat-event.publisher';
import { OrderProfileEventPublisher } from './order-profile-event.publisher';

@Module({
  providers: [
    {
      provide: ORDER_CHAT_EVENT_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        ClientProxyFactory.create({
          transport: Transport.RMQ,
          options: {
            urls: [config.getOrThrow<string>('RABBITMQ_URL')],
            queue: config.get<string>(
              'RABBITMQ_CHAT_LIFECYCLE_QUEUE',
              'chat_lifecycle_queue',
            ),
            queueOptions: { durable: true },
            persistent: true,
          },
        }),
    },
    {
      provide: ORDER_PROFILE_EVENT_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        ClientProxyFactory.create({
          transport: Transport.RMQ,
          options: {
            urls: [config.getOrThrow<string>('RABBITMQ_URL')],
            queue: config.get<string>(
              'RABBITMQ_USER_PROFILE_QUEUE',
              'user_profile_queue',
            ),
            queueOptions: { durable: true },
            persistent: true,
          },
        }),
    },
    OrderChatEventPublisher,
    OrderProfileEventPublisher,
  ],
  exports: [OrderChatEventPublisher, OrderProfileEventPublisher],
})
export class MessagingModule {}
