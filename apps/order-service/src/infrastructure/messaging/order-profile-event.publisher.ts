import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProxy } from '@nestjs/microservices';
import {
  EVENT_PATTERNS,
  type OrderCreatedEvent,
  type OrderStatusChangedEvent,
} from '@food-delivery/shared-events';
import { lastValueFrom, timeout } from 'rxjs';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';
import { ORDER_PROFILE_EVENT_CLIENT } from './messaging.constants';

@Injectable()
export class OrderProfileEventPublisher implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(OrderProfileEventPublisher.name);
  private readonly publishTimeoutMs: number;

  constructor(
    @Inject(ORDER_PROFILE_EVENT_CLIENT) private readonly client: ClientProxy,
    config: ConfigService,
  ) {
    this.publishTimeoutMs = parseIntEnv(
      config.get<string>('RABBITMQ_PUBLISH_TIMEOUT_MS'),
      5000,
    );
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
      this.logger.log('Connected to RabbitMQ (order profile publisher).');
    } catch (error) {
      this.logger.warn(`RabbitMQ not ready at startup: ${toMessage(error)}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }

  async publishOrderCreated(event: OrderCreatedEvent): Promise<void> {
    await this.tryEmit(EVENT_PATTERNS.ORDER_CREATED, event, event.orderId);
  }

  async publishOrderStatusChanged(event: OrderStatusChangedEvent): Promise<void> {
    await this.tryEmit(EVENT_PATTERNS.ORDER_STATUS_CHANGED, event, event.orderId);
  }

  private async tryEmit(
    pattern: string,
    event: OrderCreatedEvent | OrderStatusChangedEvent,
    orderId: string,
  ): Promise<void> {
    try {
      await lastValueFrom(
        this.client.emit(pattern, event).pipe(timeout(this.publishTimeoutMs)),
      );
      this.logger.log(`Published ${pattern} for order ${orderId}.`);
    } catch (error) {
      this.logger.error(
        `Could not publish ${pattern} for order ${orderId}: ${toMessage(error)}`,
      );
    }
  }
}
