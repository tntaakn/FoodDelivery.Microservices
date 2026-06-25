import { Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { randomUUID } from 'crypto';
import { OrderStatus } from '@food-delivery/shared-types';
import { OrderRepository } from '../../../domain/order/order.repository';
import { InvariantViolationError } from '../../../domain/shared/domain.error';
import { OrderProfileEventPublisher } from '../../../infrastructure/messaging/order-profile-event.publisher';
import { toOrderStatusChangedEvent } from '../order-profile-events';
import { ProcessPaymentCompletedCommand } from './process-payment-completed.command';

@CommandHandler(ProcessPaymentCompletedCommand)
export class ProcessPaymentCompletedHandler
  implements ICommandHandler<ProcessPaymentCompletedCommand, void>
{
  private readonly logger = new Logger(ProcessPaymentCompletedHandler.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly profileEvents: OrderProfileEventPublisher,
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
    if (order.status !== OrderStatus.PENDING) {
      this.logger.warn(
        `Bỏ qua payment.completed cho đơn ${order.id} vì trạng thái hiện tại là ${order.status}.`,
      );
      return;
    }

    const previousStatus = order.status;
    order.changeStatus(OrderStatus.COOKING);
    await this.orders.save(order);
    await this.profileEvents.publishOrderStatusChanged(
      toOrderStatusChangedEvent(
        order,
        previousStatus,
        randomUUID(),
        new Date().toISOString(),
      ),
    );
    this.logger.log(
      `Đã xác nhận thanh toán ${event.provider} cho đơn ${order.id}; chuyển sang COOKING/preparing.`,
    );
  }
}
