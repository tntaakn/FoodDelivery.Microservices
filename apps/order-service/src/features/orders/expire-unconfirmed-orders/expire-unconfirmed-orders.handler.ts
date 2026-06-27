import { Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { OrderRepository } from '../../../domain/order/order.repository';
import { OrderOutboxFactory } from '../../../infrastructure/messaging/order-outbox.factory';
import { toMessage } from '../../../common/util/to-message';
import { ExpireUnconfirmedOrdersCommand } from './expire-unconfirmed-orders.command';

/**
 * Compensation for the "restaurant never accepts the order" gap introduced by
 * the CONFIRMING acceptance step. An order placed/paid but left CONFIRMING past
 * the window is CANCELLED through the aggregate, and the cancellation propagates
 * as integration events (`order.status.changed` → user-profile read-model
 * reverts the snapshot; `order.closed` → chat-service closes any conversations),
 * both enqueued in the SAME transaction as the cancellation via the outbox.
 *
 * Concurrency-safe: if the restaurant accepts at the same moment, the order is no
 * longer CONFIRMING (or the optimistic version check fails) and it is skipped —
 * the sweep never overrides a genuine confirmation.
 */
@CommandHandler(ExpireUnconfirmedOrdersCommand)
export class ExpireUnconfirmedOrdersHandler
  implements ICommandHandler<ExpireUnconfirmedOrdersCommand, number>
{
  private readonly logger = new Logger(ExpireUnconfirmedOrdersHandler.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OrderOutboxFactory,
  ) {}

  async execute(command: ExpireUnconfirmedOrdersCommand): Promise<number> {
    const cutoff = new Date(Date.now() - command.timeoutMs);
    const expired = await this.orders.findUnconfirmedOrdersOlderThan(
      cutoff,
      command.batchSize,
    );

    let cancelled = 0;
    for (const order of expired) {
      const previousStatus = order.status; // CONFIRMING
      try {
        order.cancel();
        await this.orders.save(order, [
          this.outbox.orderStatusChanged(order, previousStatus),
          this.outbox.orderClosed(order),
        ]);
        cancelled += 1;
        this.logger.warn(
          `Tự động huỷ đơn ${order.id} do nhà hàng không xác nhận quá hạn (${command.timeoutMs}ms).`,
        );
      } catch (error) {
        // Lost the optimistic CAS (the restaurant just confirmed) or another
        // transient issue — leave it; the next sweep re-checks.
        this.logger.warn(
          `Bỏ qua huỷ đơn ${order.id} (có thể vừa được xác nhận/cập nhật): ${toMessage(error)}`,
        );
      }
    }
    return cancelled;
  }
}
