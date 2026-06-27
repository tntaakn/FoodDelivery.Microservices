import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { EVENT_PATTERNS } from '@food-delivery/shared-events';
import { OrderStatus, PaymentMethod } from '@food-delivery/shared-types';
import { Order } from '../../../domain/order/order.entity';
import { OrderRepository } from '../../../domain/order/order.repository';
import { PaymentClient } from '../../../domain/payment/payment.client';
import { OrderOutboxFactory } from '../../../infrastructure/messaging/order-outbox.factory';
import { ProcessCheckoutCommand } from './process-checkout.command';

/**
 * Heart of the checkout consumer — idempotent creation of an Order from a
 * CartCheckoutEvent.
 *
 * Two layers of dedup, so a RabbitMQ redelivery can NEVER create a 2nd order:
 *  1. Fast path: skip if the eventId is already in the ProcessedEvent ledger.
 *  2. Race-proof path: `createForEvent` writes the order, the ledger row, AND the
 *     `order.created` outbox row in ONE transaction; a concurrent duplicate
 *     collides on a unique constraint and the whole transaction rolls back.
 *
 * The integration event is no longer published best-effort here — it is enqueued
 * to the outbox atomically with the order, and the relay publishes it with
 * confirms. That closes the dual-write gap (order persisted but event lost).
 */
@CommandHandler(ProcessCheckoutCommand)
export class ProcessCheckoutHandler
  implements ICommandHandler<ProcessCheckoutCommand, void>
{
  private readonly logger = new Logger(ProcessCheckoutHandler.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly payments: PaymentClient,
    private readonly outbox: OrderOutboxFactory,
  ) {}

  async execute(command: ProcessCheckoutCommand): Promise<void> {
    const { event } = command;

    // (1) Fast path — already processed? Skip without opening a transaction.
    if (await this.orders.hasProcessedEvent(event.eventId)) {
      this.logger.warn(
        `Bỏ qua sự kiện đã xử lý (eventId=${event.eventId}, cartId=${event.cartId}).`,
      );
      return;
    }

    // Build the order — domain enforces every invariant (non-empty lines, money,
    // total = sum of lines). A violation throws a DomainError ⇒ poison message.
    const paymentMethod = event.paymentMethod ?? PaymentMethod.COD;
    const order = Order.createFromCheckout({
      id: randomUUID(),
      cartId: event.cartId,
      customerId: event.customerId,
      restaurantId: event.restaurantId,
      deliveryAddress: event.deliveryAddress,
      items: event.items,
      expectedTotalMinor: event.totalMinor,
      paymentMethod,
    });

    if (paymentMethod === PaymentMethod.COD) {
      // COD has no online payment step, but it still needs the restaurant to
      // accept it before preparation starts — so it goes to CONFIRMING, not
      // straight to COOKING. The restaurant confirm advances it to COOKING.
      order.changeStatus(OrderStatus.CONFIRMING);
    } else {
      const { paymentUrl } = await this.payments.createVnpayPayment({
        orderId: order.id,
        amountMinor: order.totalMinor,
        customerIp: event.customerIp,
      });
      order.attachPaymentUrl(paymentUrl);
    }

    // (2) Atomic create-order + mark-processed + enqueue order.created. P2002 on a
    // concurrent duplicate is swallowed inside the repo and reported as created:false.
    const { created } = await this.orders.createForEvent(
      order,
      { eventId: event.eventId, eventName: EVENT_PATTERNS.CART_CHECKOUT },
      [this.outbox.orderCreated(order)],
    );

    if (created) {
      this.logger.log(
        `Đã tạo đơn ${order.id} từ cart ${event.cartId} cho khách ${event.customerId} ` +
          `(${order.items.length} món, tổng ${order.totalMinor} VND, ${order.paymentMethod}).`,
      );
    } else {
      this.logger.warn(
        `Phát hiện trùng ở tầng DB (eventId=${event.eventId}, cartId=${event.cartId}) — bỏ qua, không tạo đơn mới.`,
      );
    }
  }
}
