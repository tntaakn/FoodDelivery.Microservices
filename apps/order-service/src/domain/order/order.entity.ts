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
  /** Delivery state — now part of the aggregate, not a side table mutated raw. */
  assignedShipperId: string | null;
  assignedShipperName: string | null;
  restaurantHandoffConfirmedAt: Date | null;
  shipperPickupConfirmedAt: Date | null;
  /** Optimistic-concurrency token (matched + incremented on every save). */
  version: number;
  createdAt: Date;
}

/**
 * Allowed status transitions. An order moves forward through the lifecycle and
 * can be CANCELLED from any non-terminal state. COMPLETED and CANCELLED are
 * terminal (no outgoing transitions). Re-applying the current status is a no-op.
 */
const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.CONFIRMING, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMING]: [OrderStatus.COOKING, OrderStatus.CANCELLED],
  [OrderStatus.COOKING]: [OrderStatus.DELIVERING, OrderStatus.CANCELLED],
  [OrderStatus.DELIVERING]: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  [OrderStatus.COMPLETED]: [],
  [OrderStatus.CANCELLED]: [],
};

/**
 * Order aggregate root. A placed order is a historical record: its lines and the
 * money on them are frozen at checkout. What mutates afterwards is its `status`
 * AND its delivery state (assigned shipper + the two-sided pickup handoff), all
 * along the lifecycle the state machine permits.
 *
 * Pure TypeScript: no Prisma, no NestJS. Every invariant — total = sum of lines,
 * legal status transitions, "both sides confirm before DELIVERING", "one shipper
 * per order" — is enforced INSIDE here and cannot be bypassed by a handler or a
 * raw `updateMany`. (Before this, the shipper/handoff fields lived only in the
 * Prisma schema and were mutated around the domain — the split-brain the report
 * flagged. They are now owned by the aggregate.)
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
      assignedShipperId: null,
      assignedShipperName: null,
      restaurantHandoffConfirmedAt: null,
      shipperPickupConfirmedAt: null,
      version: 0,
      createdAt: new Date(),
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

  /**
   * The restaurant accepts the order: CONFIRMING → COOKING ("đang chuẩn bị").
   * This is the explicit acceptance gate added so a paid/placed order does not
   * start being prepared until the restaurant confirms it. WHO may call this is
   * enforced at the application edge (owning restaurant / admin only).
   */
  confirmByRestaurant(): void {
    if (this.props.status !== OrderStatus.CONFIRMING) {
      throw new IllegalStateTransitionError(
        'Chỉ xác nhận đơn đang chờ nhà hàng xác nhận.',
      );
    }
    this.props.status = OrderStatus.COOKING;
  }

  /** Compensating transaction: cancel a non-terminal order (e.g. VNPay timeout). */
  cancel(): void {
    this.changeStatus(OrderStatus.CANCELLED);
  }

  attachPaymentUrl(url: string): void {
    const trimmed = (url ?? '').trim();
    if (trimmed.length === 0) {
      throw new InvariantViolationError('Đường dẫn thanh toán không được rỗng.');
    }
    this.props.paymentUrl = trimmed;
  }

  /**
   * A shipper claims this order. Enforces "one shipper per order" and "only a
   * COOKING/preparing order can be claimed". Concurrency between two shippers is
   * resolved at save time by the optimistic `version` check.
   */
  assignShipper(shipperId: string, shipperName: string | null): void {
    if (this.props.status !== OrderStatus.COOKING) {
      throw new IllegalStateTransitionError(
        'Đơn chưa ở trạng thái đang chuẩn bị để nhận giao.',
      );
    }
    if (this.props.assignedShipperId !== null) {
      throw new IllegalStateTransitionError('Đơn đã được tài xế khác nhận.');
    }
    const id = Order.assertId(shipperId, 'shipperId');
    this.props.assignedShipperId = id;
    const trimmed = (shipperName ?? '').trim();
    this.props.assignedShipperName = trimmed.length > 0 ? trimmed : id;
  }

  /** Restaurant side of the pickup handoff. Promotes to DELIVERING once both sides confirm. */
  confirmRestaurantHandoff(now: Date): void {
    this.assertHandoffPreconditions();
    if (this.props.restaurantHandoffConfirmedAt === null) {
      this.props.restaurantHandoffConfirmedAt = now;
    }
    this.promoteIfHandoffComplete();
  }

  /** Shipper side of the pickup handoff. Promotes to DELIVERING once both sides confirm. */
  confirmShipperPickup(now: Date): void {
    this.assertHandoffPreconditions();
    if (this.props.shipperPickupConfirmedAt === null) {
      this.props.shipperPickupConfirmedAt = now;
    }
    this.promoteIfHandoffComplete();
  }

  private assertHandoffPreconditions(): void {
    if (this.props.status !== OrderStatus.COOKING) {
      throw new IllegalStateTransitionError(
        'Chỉ xác nhận bàn giao khi đơn đang chuẩn bị.',
      );
    }
    if (this.props.assignedShipperId === null) {
      throw new IllegalStateTransitionError('Chưa có tài xế nhận đơn.');
    }
  }

  private promoteIfHandoffComplete(): void {
    if (
      this.props.status === OrderStatus.COOKING &&
      this.props.restaurantHandoffConfirmedAt !== null &&
      this.props.shipperPickupConfirmedAt !== null
    ) {
      this.props.status = OrderStatus.DELIVERING;
    }
  }

  /** True if `userId` is the shipper assigned to this order (delivery ownership). */
  isAssignedShipper(userId: string): boolean {
    return this.props.assignedShipperId !== null && this.props.assignedShipperId === userId;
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
  get assignedShipperId(): string | null {
    return this.props.assignedShipperId;
  }
  get assignedShipperName(): string | null {
    return this.props.assignedShipperName;
  }
  get restaurantHandoffConfirmedAt(): Date | null {
    return this.props.restaurantHandoffConfirmedAt;
  }
  get shipperPickupConfirmedAt(): Date | null {
    return this.props.shipperPickupConfirmedAt;
  }
  get version(): number {
    return this.props.version;
  }
  get createdAt(): Date {
    return this.props.createdAt;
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
