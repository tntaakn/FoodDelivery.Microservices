import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProxyFactory, Transport } from '@nestjs/microservices';
import { CartEventPublisher } from './cart-event.publisher';
import { CART_EVENT_CLIENT } from './messaging.constants';

/**
 * Wires the RabbitMQ ClientProxy (RMQ transport) and the publisher around it.
 * `durable` + `persistent` keep the queue and its messages alive across a broker
 * restart, so a checkout event isn't lost (order-service consumes it next phase).
 */
@Module({
  providers: [
    {
      provide: CART_EVENT_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        ClientProxyFactory.create({
          transport: Transport.RMQ,
          options: {
            urls: [config.getOrThrow<string>('RABBITMQ_URL')],
            queue: config.get<string>(
              'RABBITMQ_CART_CHECKOUT_QUEUE',
              'cart_checkout_queue',
            ),
            queueOptions: { durable: true },
            persistent: true,
          },
        }),
    },
    CartEventPublisher,
  ],
  exports: [CartEventPublisher],
})
export class MessagingModule {}
