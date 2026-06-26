import { Module } from '@nestjs/common';
import { OutboxRelay } from './outbox-relay';
import { RabbitGateway } from './rabbit.gateway';
import { RestaurantOutboxFactory } from './restaurant-outbox.factory';

/**
 * Messaging infrastructure for restaurant-service. It only PRODUCES events
 * (`menu.item.updated`), so the gateway owns no consumer/DLQ topology — just the
 * confirm-channel publisher used by the outbox relay. The relay drains the
 * transactional outbox and publishes with confirms.
 */
@Module({
  providers: [RabbitGateway, RestaurantOutboxFactory, OutboxRelay],
  exports: [RabbitGateway, RestaurantOutboxFactory],
})
export class MessagingModule {}
