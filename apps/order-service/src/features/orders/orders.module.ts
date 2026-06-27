import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { MessagingModule } from '../../infrastructure/messaging/messaging.module';
import { PaymentModule } from '../../infrastructure/payment/payment.module';
import { PersistenceModule } from '../../infrastructure/persistence/persistence.module';
import { AssignDeliveryController } from './assign-delivery/assign-delivery.controller';
import { AssignDeliveryHandler } from './assign-delivery/assign-delivery.handler';
import { ExpirePendingPaymentsHandler } from './expire-pending-payments/expire-pending-payments.handler';
import { ExpirePendingPaymentsWorker } from './expire-pending-payments/expire-pending-payments.worker';
import { ExpireUnconfirmedOrdersHandler } from './expire-unconfirmed-orders/expire-unconfirmed-orders.handler';
import { ExpireUnconfirmedOrdersWorker } from './expire-unconfirmed-orders/expire-unconfirmed-orders.worker';
import { GetOrderController } from './get-order/get-order.controller';
import { GetOrderHandler } from './get-order/get-order.handler';
import { GetOrdersController } from './get-orders/get-orders.controller';
import { GetOrdersHandler } from './get-orders/get-orders.handler';
import { ListDeliveriesController } from './list-deliveries/list-deliveries.controller';
import { ListDeliveriesHandler } from './list-deliveries/list-deliveries.handler';
import { ListOrdersByRestaurantController } from './list-orders-by-restaurant/list-orders-by-restaurant.controller';
import { ListOrdersByRestaurantHandler } from './list-orders-by-restaurant/list-orders-by-restaurant.handler';
import { ProcessCheckoutController } from './process-checkout/process-checkout.controller';
import { ProcessCheckoutHandler } from './process-checkout/process-checkout.handler';
import { ProcessPaymentCompletedController } from './process-payment-completed/process-payment-completed.controller';
import { ProcessPaymentCompletedHandler } from './process-payment-completed/process-payment-completed.handler';
import { UpdateStatusController } from './update-status/update-status.controller';
import { UpdateStatusHandler } from './update-status/update-status.handler';

/**
 * The Order bounded context, one folder per vertical slice:
 *  - process-checkout          : RMQ consumer (CartCheckoutEvent → create Order)
 *  - process-payment-completed : RMQ consumer (PaymentCompletedEvent → COOKING)
 *  - expire-pending-payments   : background sweep — cancels VNPay orders stuck PENDING
 *  - expire-unconfirmed-orders : background sweep — cancels orders stuck CONFIRMING
 *  - get-orders / get-order    : HTTP queries
 *  - list-orders-by-restaurant / list-deliveries : HTTP board queries
 *  - assign-delivery           : HTTP command — shipper claims an order
 *  - update-status             : HTTP command — lifecycle + two-sided pickup handoff
 *
 * All write paths now go through the Order aggregate + the transactional outbox
 * (MessagingModule); no slice mutates Prisma around the domain anymore.
 */
@Module({
  imports: [CqrsModule, PersistenceModule, PaymentModule, MessagingModule],
  controllers: [
    ProcessCheckoutController,
    ProcessPaymentCompletedController,
    GetOrdersController,
    ListOrdersByRestaurantController,
    ListDeliveriesController,
    GetOrderController,
    AssignDeliveryController,
    UpdateStatusController,
  ],
  providers: [
    ProcessCheckoutHandler,
    ProcessPaymentCompletedHandler,
    ExpirePendingPaymentsHandler,
    ExpirePendingPaymentsWorker,
    ExpireUnconfirmedOrdersHandler,
    ExpireUnconfirmedOrdersWorker,
    GetOrdersHandler,
    ListOrdersByRestaurantHandler,
    ListDeliveriesHandler,
    GetOrderHandler,
    AssignDeliveryHandler,
    UpdateStatusHandler,
  ],
})
export class OrdersModule {}
