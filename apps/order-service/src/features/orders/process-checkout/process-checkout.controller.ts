import { Controller, Logger, ServiceUnavailableException } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import {
  Ctx,
  EventPattern,
  Payload,
  type RmqContext,
} from '@nestjs/microservices';
import { Prisma } from '@prisma/client';
import {
  type CartCheckoutEvent,
  EVENT_PATTERNS,
} from '@food-delivery/shared-events';
import { toMessage } from '../../../common/util/to-message';
import { ProcessCheckoutCommand } from './process-checkout.command';

/**
 * RabbitMQ consumer for CartCheckoutEvent. Runs on the RMQ microservice that
 * main.ts attaches with `noAck: false` (MANUAL ack) — so a message is only
 * removed from the queue once we've durably persisted its order. If the process
 * dies mid-handle, the unacked message is redelivered (and our idempotency makes
 * that safe).
 *
 * ACK / NACK policy:
 *  - Success or idempotent skip ⇒ ack (done with it).
 *  - Transient infrastructure fault (DB unreachable / timed out / connection
 *    dropped) ⇒ nack + requeue, so it retries once the dependency recovers.
 *  - Anything else is a POISON message that can never succeed on retry — a broken
 *    invariant, a malformed payload, OR a deterministic DB rejection (e.g. a
 *    value that violates a column constraint). We ack it (drop) rather than
 *    requeue, because requeuing a deterministic failure loops forever AND (with
 *    prefetchCount=1) head-of-line-blocks every later checkout behind it.
 *
 * The transient/poison split is therefore by Prisma error CODE, not by error
 * class: most PrismaClientKnownRequestError codes are deterministic data errors
 * (poison); only the connection/timeout codes are worth a retry.
 *
 * ⚠ Residual limit: a *sustained* DB outage still requeues in a loop until the DB
 * recovers, and a dropped poison message is logged but not preserved. A
 * production system would route poison to a dead-letter queue and add backoff;
 * deferred for this phase (documented in CONTEXT.md).
 */
@Controller()
export class ProcessCheckoutController {
  private readonly logger = new Logger(ProcessCheckoutController.name);

  /**
   * Prisma error codes that signal a recoverable connection/availability fault
   * (worth requeuing). Everything else is treated as a deterministic, poison
   * failure. See https://www.prisma.io/docs/orm/reference/error-reference.
   */
  private static readonly TRANSIENT_DB_CODES = new Set<string>([
    'P1001', // can't reach database server
    'P1002', // database server reached but timed out
    'P1008', // operations timed out
    'P1017', // server has closed the connection
    'P2024', // timed out fetching a connection from the pool
  ]);

  constructor(private readonly commandBus: CommandBus) {}

  @EventPattern(EVENT_PATTERNS.CART_CHECKOUT)
  async handleCartCheckout(
    @Payload() event: CartCheckoutEvent,
    @Ctx() context: RmqContext,
  ): Promise<void> {
    const channel = context.getChannelRef();
    const originalMsg = context.getMessage();

    try {
      await this.commandBus.execute(new ProcessCheckoutCommand(event));
      channel.ack(originalMsg);
    } catch (error) {
      if (this.isTransient(error)) {
        this.logger.error(
          `Lỗi hạ tầng khi xử lý checkout (cartId=${event?.cartId}), requeue để thử lại: ${toMessage(error)}`,
        );
        channel.nack(originalMsg, false, true); // requeue
      } else {
        // Poison message: deterministic failure (bad data / invariant). Requeuing
        // would loop forever, so we drop it (ack) and log loudly for traceability.
        this.logger.error(
          `Bỏ (drop) sự kiện không thể xử lý (eventId=${event?.eventId}, cartId=${event?.cartId}): ${toMessage(error)}`,
        );
        channel.ack(originalMsg);
      }
    }
  }

  /**
   * Only genuine, recoverable infrastructure faults are worth requeuing;
   * everything else (including deterministic DB rejections like an out-of-range
   * value) is poison and must be dropped, never looped.
   */
  private isTransient(error: unknown): boolean {
    // Can't establish/initialise the connection, or the engine panicked — a new
    // attempt against a recovered DB can plausibly succeed.
    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      error instanceof Prisma.PrismaClientRustPanicError ||
      error instanceof ServiceUnavailableException
    ) {
      return true;
    }
    // Connection/availability codes only. All OTHER known-request codes (P2xxx
    // data/constraint errors, value-out-of-range, etc.) are deterministic → poison.
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return ProcessCheckoutController.TRANSIENT_DB_CODES.has(error.code);
    }
    return false;
  }
}
