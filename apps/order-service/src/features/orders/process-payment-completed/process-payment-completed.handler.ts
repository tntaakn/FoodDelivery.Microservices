import { Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { OrderStatus } from '@food-delivery/shared-types';
import { OrderRepository } from '../../../domain/order/order.repository';
import { InvariantViolationError } from '../../../domain/shared/domain.error';
import { OrderOutboxFactory } from '../../../infrastructure/messaging/order-outbox.factory';
import { ProcessPaymentCompletedCommand } from './process-payment-completed.command';

@CommandHandler(ProcessPaymentCompletedCommand)
export class ProcessPaymentCompletedHandler
  implements ICommandHandler<ProcessPaymentCompletedCommand, void>
{
  private readonly logger = new Logger(ProcessPaymentCompletedHandler.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OrderOutboxFactory,
  ) {}

  async execute(command: ProcessPaymentCompletedCommand): Promise<void> {
    const { event } = command;
    const order = await this.orders.findById(event.orderId);
    if (order === null) {
      throw new InvariantViolationError(
        `Không tìm thấy đơn hàng '${event.orderId}' cho thanh toán ${event.provider}.`,
      );
    }
    if (order.totalMinor !== event.amountMinor) {
      throw new InvariantViolationError(
        `Số tiền thanh toán không khớp đơn ${event.orderId} (event=${event.amountMinor}, order=${order.totalMinor}).`,
      );
    }
    // Idempotency by state guard: if it already left PENDING (a duplicate IPN, or
    // the timeout sweep already cancelled it), there is nothing to do.
    if (order.status !== OrderStatus.PENDING) {
      this.logger.warn(
        `Bỏ qua payment.completed cho đơn ${order.id} vì trạng thái hiện tại là ${order.status}.`,
      );
      return;
    }

    const previousStatus = order.status;
    // Payment succeeded, but the order still needs the restaurant to accept it,
    // so it moves to CONFIRMING (not COOKING). The restaurant confirm advances it.
    order.changeStatus(OrderStatus.CONFIRMING);
    await this.orders.save(order, [
      this.outbox.orderStatusChanged(order, previousStatus),
    ]);
    this.logger.log(
      `Đã xác nhận thanh toán ${event.provider} cho đơn ${order.id}; chờ nhà hàng xác nhận (CONFIRMING).`,
    );
  }
}
