import { OrderStatus, PaymentMethod } from '@food-delivery/shared-types';
import {
  IllegalStateTransitionError,
  InvariantViolationError,
} from '../shared/domain.error';
import { MAX_MONEY_MINOR, OrderItem } from './order-item';

export interface OrderProps {
  id: string;
  cartId: string;
  customerId: string;
  restaurantId: string;
  deliveryAddress: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentUrl: string | null;
  items: OrderItem[];
  totalMinor: number;
}

/**
 * Allowed status transitions. An order moves forward through the lifecycle and
 * can be CANCELLED from any non-terminal state. COMPLETED and CANCELLED are
 * terminal (no outgoing transitions). Re-applying the current status is a no-op.
 */
const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.COOKING, OrderStatus.CANCELLED],
  [OrderStatus.COOKING]: [OrderStatus.DELIVERING, OrderStatus.CANCELLED],
  [OrderStatus.DELIVERING]: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  [OrderStatus.COMPLETED]: [],
  [OrderStatus.CANCELLED]: [],
};

/**
 * Order aggregate root. A placed order is a historical record: its lines and the
 * money on them are frozen at checkout. The only thing that mutates afterwards is
 * its `status`, and only along the lifecycle the state machine permits.
 *
 * Pure TypeScript: no Prisma, no NestJS. Invariants (the total equals the sum of
 * the lines; status transitions are legal) are enforced INSIDE here and cannot be
 * bypassed by a handler or repository.
 */
export class Order {
  private constructor(private props: OrderProps) {}

  /**
   * Build a fresh PENDING order from a checkout. The total is RECOMPUTED from the
   * lines (server-authoritative — an order's total IS the sum of its lines), and
   * the `expectedTotalMinor` carried on the event is cross-checked: a mismatch
   * means the payload was corrupted in transit, so we refuse to persist a
   * mis-totalled order rather than trust the incoming number.
   */
  static createFromCheckout(input: {
    id: string;
    cartId: string;
    customerId: string;
    restaurantId: string;
    deliveryAddress: string;
    items: Array<{
      menuItemId: string;
      name: string;
      unitMinor: number;
      quantity: number;
    }>;
    expectedTotalMinor: number;
    paymentMethod: PaymentMethod;
  }): Order {
    const rawItems = Array.isArray(input.items) ? input.items : [];
    const items = rawItems.map((line) => OrderItem.create(line));
    if (items.length === 0) {
      throw new InvariantViolationError('Đơn hàng phải có ít nhất một món.');
    }

    const totalMinor = items.reduce((sum, item) => sum + item.lineTotalMinor, 0);
    // Bound the total so it fits the `Int` (32-bit) column and never loses
    // integer precision in JS. A value past this is rejected as a DomainError
    // (→ poison, dropped) rather than overflowing at INSERT and looping forever.
    if (!Number.isSafeInteger(totalMinor) || totalMinor > MAX_MONEY_MINOR) {
      throw new InvariantViolationError(
        `Tổng tiền (${totalMinor}) vượt mức cho phép (tối đa ${MAX_MONEY_MINOR}).`,
      );
    }
    if (input.expectedTotalMinor !== totalMinor) {
      throw new InvariantViolationError(
        `Tổng tiền không khớp tổng các dòng (event=${input.expectedTotalMinor}, tính lại=${totalMinor}).`,
      );
    }

    return new Order({
      id: Order.assertId(input.id, 'id'),
      cartId: Order.assertId(input.cartId, 'cartId'),
      customerId: Order.assertId(input.customerId, 'customerId'),
      restaurantId: Order.assertId(input.restaurantId, 'restaurantId'),
      deliveryAddress: Order.assertDeliveryAddress(input.deliveryAddress),
      status: OrderStatus.PENDING,
      paymentMethod: Order.assertPaymentMethod(input.paymentMethod),
      paymentUrl: null,
      items,
      totalMinor,
    });
  }

  /** Rehydrate from persistence (already-valid data; no invariant re-checks). */
  static fromPersistence(props: OrderProps): Order {
    return new Order({ ...props, items: [...props.items] });
  }

  /**
   * Business operation: move the order to `next`, enforcing the lifecycle.
   * Re-applying the current status is an idempotent no-op; any other illegal
   * move throws (→ 409 Conflict at the edge).
   */
  changeStatus(next: OrderStatus): void {
    const current = this.props.status;
    if (next === current) return; // idempotent no-op

    if (!ALLOWED_TRANSITIONS[current].includes(next)) {
      throw new IllegalStateTransitionError(
        `Không thể chuyển trạng thái đơn từ ${current} sang ${next}.`,
      );
    }
    this.props.status = next;
  }

  attachPaymentUrl(url: string): void {
    const trimmed = (url ?? '').trim();
    if (trimmed.length === 0) {
      throw new InvariantViolationError('Đường dẫn thanh toán không được rỗng.');
    }
    this.props.paymentUrl = trimmed;
  }

  get id(): string {
    return this.props.id;
  }
  get cartId(): string {
    return this.props.cartId;
  }
  get customerId(): string {
    return this.props.customerId;
  }
  get restaurantId(): string {
    return this.props.restaurantId;
  }
  get deliveryAddress(): string {
    return this.props.deliveryAddress;
  }
  get status(): OrderStatus {
    return this.props.status;
  }
  get paymentMethod(): PaymentMethod {
    return this.props.paymentMethod;
  }
  get paymentUrl(): string | null {
    return this.props.paymentUrl;
  }
  get totalMinor(): number {
    return this.props.totalMinor;
  }
  get items(): readonly OrderItem[] {
    return this.props.items;
  }

  private static assertId(value: string, field: string): string {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new InvariantViolationError(`Trường '${field}' không được rỗng.`);
    }
    return value.trim();
  }

  private static assertDeliveryAddress(value: string): string {
    const trimmed = (value ?? '').trim();
    if (trimmed.length === 0) {
      throw new InvariantViolationError('Địa chỉ giao hàng không được rỗng.');
    }
    return trimmed;
  }

  private static assertPaymentMethod(value: PaymentMethod): PaymentMethod {
    if (!Object.values(PaymentMethod).includes(value)) {
      throw new InvariantViolationError('Phương thức thanh toán không hợp lệ.');
    }
    return value;
  }
}
