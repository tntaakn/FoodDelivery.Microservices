import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientProxy } from '@nestjs/microservices';
import {
  EVENT_PATTERNS,
  type PaymentCompletedEvent,
} from '@food-delivery/shared-events';
import { lastValueFrom, timeout } from 'rxjs';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';
import { PAYMENT_EVENT_CLIENT } from './messaging.constants';

@Injectable()
export class PaymentEventPublisher implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PaymentEventPublisher.name);
  private readonly publishTimeoutMs: number;

  constructor(
    @Inject(PAYMENT_EVENT_CLIENT) private readonly client: ClientProxy,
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
      this.logger.log('Connected to RabbitMQ (payment publisher).');
    } catch (error) {
      this.logger.warn(`RabbitMQ chưa sẵn sàng lúc khởi động: ${toMessage(error)}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }

  async publishPaymentCompleted(event: PaymentCompletedEvent): Promise<void> {
    try {
      await lastValueFrom(
        this.client
          .emit(EVENT_PATTERNS.PAYMENT_COMPLETED, event)
          .pipe(timeout(this.publishTimeoutMs)),
      );
      this.logger.log(
        `Đã phát ${EVENT_PATTERNS.PAYMENT_COMPLETED} cho đơn ${event.orderId}.`,
      );
    } catch (error) {
      this.logger.error(
        `Lỗi phát payment.completed (order ${event.orderId}): ${toMessage(error)}`,
      );
      throw new ServiceUnavailableException(
        'Hệ thống xử lý đơn đang gián đoạn, vui lòng thử lại.',
      );
    }
  }
}
