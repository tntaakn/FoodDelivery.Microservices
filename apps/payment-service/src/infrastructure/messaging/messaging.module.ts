import { Module } from '@nestjs/common';
import { PaymentEventPublisher } from './payment-event.publisher';
import { RabbitGateway } from './rabbit.gateway';

/**
 * Messaging for payment-service — producer only (`payment.completed`). Uses the
 * confirm-channel `RabbitGateway` instead of the old non-confirm `ClientProxy`,
 * so a published payment event is guaranteed to be durably accepted by the broker.
 */
@Module({
  providers: [RabbitGateway, PaymentEventPublisher],
  exports: [PaymentEventPublisher],
})
export class MessagingModule {}
