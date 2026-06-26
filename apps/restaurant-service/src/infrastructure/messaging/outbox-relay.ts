import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { backoffMsForAttempt } from '@food-delivery/shared-messaging';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';
import { PrismaService } from '../prisma/prisma.service';
import { RabbitGateway } from './rabbit.gateway';

/**
 * The Outbox RELAY — the second half of the transactional outbox. It polls the
 * `OutboxMessage` table for PENDING rows whose backoff window has elapsed,
 * publishes each to RabbitMQ WITH PUBLISHER CONFIRMS, and only then marks it
 * PUBLISHED. Because publishing is at-least-once and downstream consumers dedupe
 * on the stable `eventId`, the net effect is effectively-once delivery with no
 * lost events even if the process crashes between the DB commit and the publish.
 *
 * Single-instance per service: the tick is non-reentrant (a `running` guard) and
 * processes rows sequentially, so there is no double-publish from this relay.
 */
@Injectable()
export class OutboxRelay implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelay.name);
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private readonly maxAttempts: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbit: RabbitGateway,
    config: ConfigService,
  ) {
    this.intervalMs = parseIntEnv(config.get<string>('OUTBOX_POLL_INTERVAL_MS'), 2000);
    this.batchSize = parseIntEnv(config.get<string>('OUTBOX_BATCH_SIZE'), 50);
    this.maxAttempts = parseIntEnv(config.get<string>('OUTBOX_MAX_ATTEMPTS'), 10);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    // Don't keep the event loop alive solely for the relay.
    this.timer.unref?.();
    this.logger.log(`Outbox relay started (every ${this.intervalMs}ms).`);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return; // never overlap ticks
    this.running = true;
    try {
      const pending = await this.prisma.outboxMessage.findMany({
        where: { status: 'PENDING', availableAt: { lte: new Date() } },
        orderBy: { createdAt: 'asc' },
        take: this.batchSize,
      });
      for (const row of pending) {
        await this.publishOne(row);
      }
    } catch (error) {
      // A DB blip just means we retry next tick; never let it kill the timer.
      this.logger.error(`Outbox relay tick failed: ${toMessage(error)}`);
    } finally {
      this.running = false;
    }
  }

  private async publishOne(row: {
    id: string;
    eventId: string;
    eventName: string;
    queue: string;
    payload: unknown;
    attempts: number;
  }): Promise<void> {
    try {
      await this.rabbit.publish(row.queue, row.eventName, row.payload);
      await this.prisma.outboxMessage.update({
        where: { id: row.id },
        data: { status: 'PUBLISHED', publishedAt: new Date(), lastError: null },
      });
      this.logger.log(
        `Relayed ${row.eventName} (eventId=${row.eventId}) -> ${row.queue}.`,
      );
    } catch (error) {
      const attempts = row.attempts + 1;
      const exhausted = attempts >= this.maxAttempts;
      await this.prisma.outboxMessage.update({
        where: { id: row.id },
        data: {
          attempts,
          lastError: toMessage(error).slice(0, 500),
          ...(exhausted
            ? { status: 'FAILED' }
            : { availableAt: new Date(Date.now() + backoffMsForAttempt(attempts)) }),
        },
      });
      this.logger.error(
        `Outbox publish failed for ${row.eventName} (eventId=${row.eventId}, attempt ${attempts}` +
          `${exhausted ? ', PARKED as FAILED' : ''}): ${toMessage(error)}`,
      );
    }
  }
}
