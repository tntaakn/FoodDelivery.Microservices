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
  type DeliveryAssignedEvent,
  EVENT_PATTERNS,
  type OrderClosedEvent,
} from '@food-delivery/shared-events';
import { lastValueFrom, timeout } from 'rxjs';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';
import { ORDER_CHAT_EVENT_CLIENT } from './messaging.constants';

@Injectable()
export class OrderChatEventPublisher implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(OrderChatEventPublisher.name);
  private readonly publishTimeoutMs: number;

  constructor(
    @Inject(ORDER_CHAT_EVENT_CLIENT) private readonly client: ClientProxy,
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
      this.logger.log('Connected to RabbitMQ (order chat lifecycle publisher).');
    } catch (error) {
      this.logger.warn(`RabbitMQ chưa sẵn sàng lúc khởi động: ${toMessage(error)}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }

  async publishDeliveryAssigned(event: DeliveryAssignedEvent): Promise<void> {
    await this.tryEmit(EVENT_PATTERNS.DELIVERY_ASSIGNED, event, event.orderId);
  }

  async publishOrderClosed(event: OrderClosedEvent): Promise<void> {
    await this.tryEmit(EVENT_PATTERNS.ORDER_CLOSED, event, event.orderId);
  }

  private async tryEmit(
    pattern: string,
    event: DeliveryAssignedEvent | OrderClosedEvent,
    orderId: string,
  ): Promise<void> {
    try {
      await lastValueFrom(
        this.client.emit(pattern, event).pipe(timeout(this.publishTimeoutMs)),
      );
      this.logger.log(`Đã phát ${pattern} cho đơn ${orderId}.`);
    } catch (error) {
      this.logger.error(
        `Không phát được ${pattern} cho đơn ${orderId}: ${toMessage(error)}`,
      );
    }
  }
}
