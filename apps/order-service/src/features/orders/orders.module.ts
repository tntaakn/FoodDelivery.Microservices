import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { PersistenceModule } from '../../infrastructure/persistence/persistence.module';
import { GetOrderController } from './get-order/get-order.controller';
import { GetOrderHandler } from './get-order/get-order.handler';
import { GetOrdersController } from './get-orders/get-orders.controller';
import { GetOrdersHandler } from './get-orders/get-orders.handler';
import { ProcessCheckoutController } from './process-checkout/process-checkout.controller';
import { ProcessCheckoutHandler } from './process-checkout/process-checkout.handler';
import { UpdateStatusController } from './update-status/update-status.controller';
import { UpdateStatusHandler } from './update-status/update-status.handler';

/**
 * The Order bounded context, one folder per vertical slice:
 *  - process-checkout : RabbitMQ consumer (CartCheckoutEvent → create Order)
 *  - get-orders       : HTTP query — the customer's order list
 *  - get-order        : HTTP query — one order with its lines
 *  - update-status    : HTTP command — drive the order lifecycle state machine
 */
@Module({
  imports: [CqrsModule, PersistenceModule],
  controllers: [
    ProcessCheckoutController,
    GetOrdersController,
    GetOrderController,
    UpdateStatusController,
  ],
  providers: [
    ProcessCheckoutHandler,
    GetOrdersHandler,
    GetOrderHandler,
    UpdateStatusHandler,
  ],
})
export class OrdersModule {}
