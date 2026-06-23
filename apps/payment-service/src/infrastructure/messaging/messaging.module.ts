import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { PaymentEventPublisher } from './payment-event.publisher';
import { PAYMENT_EVENT_CLIENT } from './messaging.constants';

@Module({
  providers: [
    {
      provide: PAYMENT_EVENT_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        ClientProxyFactory.create({
          transport: Transport.RMQ,
          options: {
            urls: [config.getOrThrow<string>('RABBITMQ_URL')],
            queue: config.get<string>(
              'RABBITMQ_PAYMENT_COMPLETED_QUEUE',
              'payment_completed_queue',
            ),
            queueOptions: { durable: true },
            persistent: true,
          },
        }),
    },
    PaymentEventPublisher,
  ],
  exports: [PaymentEventPublisher],
})
export class MessagingModule {}
