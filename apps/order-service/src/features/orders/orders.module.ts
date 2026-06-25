import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { MessagingModule } from '../../infrastructure/messaging/messaging.module';
import { PaymentModule } from '../../infrastructure/payment/payment.module';
import { PersistenceModule } from '../../infrastructure/persistence/persistence.module';
import { AssignDeliveryController } from './assign-delivery/assign-delivery.controller';
import { AssignDeliveryHandler } from './assign-delivery/assign-delivery.handler';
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
 *  - process-checkout : RabbitMQ consumer (CartCheckoutEvent → create Order)
 *  - process-payment-completed : RabbitMQ consumer (PaymentCompletedEvent → COOKING/preparing)
 *  - get-orders       : HTTP query — the customer's order list
 *  - get-order        : HTTP query — one order with its lines
 *  - list-orders-by-restaurant : HTTP query — restaurant console order board
 *  - list-deliveries  : HTTP query — shipper board
 *  - assign-delivery  : HTTP command — shipper claims a COOKING/preparing order
 *  - update-status    : HTTP command — drive the lifecycle and two-sided pickup handoff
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
    GetOrdersHandler,
    ListOrdersByRestaurantHandler,
    ListDeliveriesHandler,
    GetOrderHandler,
    AssignDeliveryHandler,
    UpdateStatusHandler,
  ],
})
export class OrdersModule {}
