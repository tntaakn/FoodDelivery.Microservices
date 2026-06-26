import { Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { OrderRepository } from '../../../domain/order/order.repository';
import { OrderOutboxFactory } from '../../../infrastructure/messaging/order-outbox.factory';
import { toMessage } from '../../../common/util/to-message';
import { ExpirePendingPaymentsCommand } from './expire-pending-payments.command';

/**
 * The compensating transaction for the "VNPay order stuck at PENDING forever"
 * gap. A pure choreography saga can only move forward; here we close the loop:
 * orders whose payment never confirmed within the window are CANCELLED through
 * the aggregate, and the cancellation propagates as integration events
 * (`order.status.changed` → user-profile read-model reverts the snapshot;
 * `order.closed` → chat-service closes any conversations). Both events are
 * enqueued in the SAME transaction as the cancellation via the outbox.
 *
 * Concurrency-safe: if a real `payment.completed` lands at the same moment, the
 * order is no longer PENDING (or the optimistic version check fails) and that
 * order is skipped — the sweep never overrides a genuine payment.
 */
@CommandHandler(ExpirePendingPaymentsCommand)
export class ExpirePendingPaymentsHandler
  implements ICommandHandler<ExpirePendingPaymentsCommand, number>
{
  private readonly logger = new Logger(ExpirePendingPaymentsHandler.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OrderOutboxFactory,
  ) {}

  async execute(command: ExpirePendingPaymentsCommand): Promise<number> {
    const cutoff = new Date(Date.now() - command.timeoutMs);
    const expired = await this.orders.findPendingPaymentsOlderThan(
      cutoff,
      command.batchSize,
    );

    let cancelled = 0;
    for (const order of expired) {
      const previousStatus = order.status; // PENDING
      try {
        order.cancel();
        await this.orders.save(order, [
          this.outbox.orderStatusChanged(order, previousStatus),
          this.outbox.orderClosed(order),
        ]);
        cancelled += 1;
        this.logger.warn(
          `Tự động huỷ đơn ${order.id} do thanh toán quá hạn (${command.timeoutMs}ms).`,
        );
      } catch (error) {
        // Lost the optimistic CAS (a payment completed concurrently) or another
        // transient issue — leave it; the next sweep re-checks.
        this.logger.warn(
          `Bỏ qua huỷ đơn ${order.id} (có thể vừa được thanh toán/cập nhật): ${toMessage(error)}`,
        );
      }
    }
    return cancelled;
  }
}
