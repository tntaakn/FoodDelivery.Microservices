import type { Logger } from '@nestjs/common';
import type { RmqContext } from '@nestjs/microservices';
import type { ConsumeMessage } from 'amqplib';
import { ATTEMPTS_HEADER, MAX_DELIVERY_ATTEMPTS } from '@food-delivery/shared-messaging';
import type { RabbitGateway } from '../../infrastructure/messaging/rabbit.gateway';
import { toMessage } from '../util/to-message';

export interface ConsumeOptions {
  context: RmqContext;
  /** The MAIN queue this consumer reads from (its retry/DLQ topology is derived). */
  queue: string;
  rabbit: RabbitGateway;
  logger: Logger;
  /** True only for recoverable infrastructure faults worth a delayed retry. */
  isTransient: (error: unknown) => boolean;
  /** Short label for logs, e.g. `order.created eventId=...`. */
  describe: () => string;
  /** The actual work; throwing routes to retry (transient) or DLQ (poison). */
  run: () => Promise<void>;
}

/**
 * Manual-ack consume loop with dead-letter + delayed-retry (the broker-reliability
 * upgrade over a tight `nack(requeue=true)` loop):
 *
 *  - success / idempotent skip            -> ack
 *  - transient fault, attempts remaining  -> publish to the backoff retry queue, ack original
 *  - poison OR retries exhausted          -> park in the DLQ, ack original
 *  - broker unreachable while routing      -> nack(requeue) so the message is never lost
 *
 * The original is acked only AFTER its retry/DLQ copy is confirmed, so a message
 * is never simultaneously dropped and un-rescheduled.
 */
export async function consumeWithRetry(opts: ConsumeOptions): Promise<void> {
  const { context, queue, rabbit, logger, isTransient, describe, run } = opts;
  const channel = context.getChannelRef();
  const message = context.getMessage() as unknown as ConsumeMessage;

  try {
    await run();
    channel.ack(message);
    return;
  } catch (error) {
    const headers: Record<string, unknown> = message?.properties?.headers ?? {};
    const attempts = Number(headers[ATTEMPTS_HEADER] ?? 0);
    const transient = isTransient(error);

    try {
      if (transient && attempts < MAX_DELIVERY_ATTEMPTS) {
        const nextAttempt = attempts + 1;
        await rabbit.scheduleRetry(queue, message.content, headers, nextAttempt);
        logger.warn(
          `Lỗi tạm thời (${describe()}), lên lịch thử lại lần ${nextAttempt}: ${toMessage(error)}`,
        );
      } else {
        await rabbit.park(queue, message.content, headers, toMessage(error));
        logger.error(
          `Đưa vào DLQ ${transient ? '(đã hết lượt thử lại)' : '(poison)'} ${describe()}: ${toMessage(error)}`,
        );
      }
      channel.ack(message);
    } catch (routeError) {
      // Couldn't reach the broker to schedule the retry / park — DON'T lose it.
      logger.error(
        `Không định tuyến được lỗi tới retry/DLQ (${describe()}), requeue: ${toMessage(routeError)}`,
      );
      channel.nack(message, false, true);
    }
  }
}
