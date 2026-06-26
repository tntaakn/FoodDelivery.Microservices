import { OrderStatus, PaymentMethod } from '@food-delivery/shared-types';
import type {
  Order as OrderRow,
  OrderItem as OrderItemRow,
  Prisma,
} from '@prisma/client';
import { Order } from '../../../domain/order/order.entity';
import { OrderItem } from '../../../domain/order/order-item';

type OrderRowWithItems = OrderRow & { items: OrderItemRow[] };

/** Data Mapper between the Order aggregate and its Prisma rows. */
export class OrderMapper {
  static toDomain(row: OrderRowWithItems): Order {
    return Order.fromPersistence({
      id: row.id,
      cartId: row.cartId,
      customerId: row.customerId,
      restaurantId: row.restaurantId,
      deliveryAddress: row.deliveryAddress,
      // Prisma's enum and the shared-types enum share identical string values;
      // index the shared enum by the row's value to map without an unsafe cast.
      status: OrderStatus[row.status],
      paymentMethod: PaymentMethod[row.paymentMethod],
      paymentUrl: row.paymentUrl,
      totalMinor: row.totalMinor,
      assignedShipperId: row.assignedShipperId,
      assignedShipperName: row.assignedShipperName,
      restaurantHandoffConfirmedAt: row.restaurantHandoffConfirmedAt,
      shipperPickupConfirmedAt: row.shipperPickupConfirmedAt,
      version: row.version,
      createdAt: row.createdAt,
      // Rehydrate (no invariant re-checks): persisted lines are already valid,
      // and re-running creation rules would couple loading to the CURRENT rules.
      items: row.items.map((item) =>
        OrderItem.fromPersistence({
          menuItemId: item.menuItemId,
          name: item.name,
          unitMinor: item.unitMinor,
          quantity: item.quantity,
        }),
      ),
    });
  }

  /** Full create payload (order header + its lines) for a brand-new order. */
  static toCreateInput(order: Order): Prisma.OrderCreateInput {
    return {
      id: order.id,
      cartId: order.cartId,
      customerId: order.customerId,
      restaurantId: order.restaurantId,
      deliveryAddress: order.deliveryAddress,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentUrl: order.paymentUrl,
      totalMinor: order.totalMinor,
      items: {
        create: order.items.map((item) => ({
          menuItemId: item.menuItemId,
          name: item.name,
          unitMinor: item.unitMinor,
          quantity: item.quantity,
        })),
      },
    };
  }
}
