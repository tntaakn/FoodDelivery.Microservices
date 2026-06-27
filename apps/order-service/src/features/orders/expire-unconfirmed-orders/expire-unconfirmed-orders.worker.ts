import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import { parseIntEnv } from '../../../common/util/parse-int-env';
import { toMessage } from '../../../common/util/to-message';
import { ExpireUnconfirmedOrdersCommand } from './expire-unconfirmed-orders.command';

/**
 * Background scheduler for the unconfirmed-order timeout compensation. Every
 * `ORDER_CONFIRM_SWEEP_INTERVAL_MS` it asks the handler to cancel orders left
 * CONFIRMING longer than `ORDER_CONFIRM_TIMEOUT_MS` (default 15 minutes). A plain
 * non-reentrant interval (no extra scheduler dependency), shut down cleanly with
 * the app — mirrors the VNPay payment-timeout sweep.
 */
@Injectable()
export class ExpireUnconfirmedOrdersWorker
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(ExpireUnconfirmedOrdersWorker.name);
  private readonly intervalMs: number;
  private readonly timeoutMs: number;
  private readonly batchSize: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly commandBus: CommandBus,
    config: ConfigService,
  ) {
    this.timeoutMs = parseIntEnv(config.get<string>('ORDER_CONFIRM_TIMEOUT_MS'), 900000);
    this.intervalMs = parseIntEnv(
      config.get<string>('ORDER_CONFIRM_SWEEP_INTERVAL_MS'),
      60000,
    );
    this.batchSize = parseIntEnv(config.get<string>('ORDER_CONFIRM_SWEEP_BATCH'), 50);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref?.();
    this.logger.log(
      `Unconfirmed-order sweep started (every ${this.intervalMs}ms, timeout ${this.timeoutMs}ms).`,
    );
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const cancelled = await this.commandBus.execute(
        new ExpireUnconfirmedOrdersCommand(this.timeoutMs, this.batchSize),
      );
      if (cancelled > 0) {
        this.logger.warn(`Đã tự động huỷ ${cancelled} đơn nhà hàng không xác nhận quá hạn.`);
      }
    } catch (error) {
      this.logger.error(`Unconfirmed-order sweep failed: ${toMessage(error)}`);
    } finally {
      this.running = false;
    }
  }
}
