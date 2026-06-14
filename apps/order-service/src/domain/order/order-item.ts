import { InvariantViolationError } from '../shared/domain.error';

/** A line cannot exceed this quantity — guards against abuse. */
export const MAX_LINE_QUANTITY = 100;

/**
 * Upper bound (integer VND) for any single money field. Kept safely below
 * PostgreSQL `Int` (signed 32-bit, max 2,147,483,647): the `unitMinor` and
 * `totalMinor` columns are `Int`, so money above this would overflow at INSERT —
 * a deterministic failure that must be rejected HERE (as a DomainError → poison)
 * rather than blowing up in the DB and looping on the broker. 2e9 VND ≈ a value
 * no real food order approaches, so it never rejects a legitimate order.
 */
export const MAX_MONEY_MINOR = 2_000_000_000;

/** Plain, serializable shape of an order line. */
export interface OrderItemSnapshot {
  menuItemId: string;
  name: string;
  /** Unit price in integer VND (frozen at checkout time). */
  unitMinor: number;
  quantity: number;
}

/**
 * An order line (one menu item + how many). A rich value object: the quantity
 * and price invariants are enforced INSIDE here, so a line can never hold a
 * negative quantity or a fractional price. Pure TypeScript — no NestJS, no Prisma.
 *
 * Unlike the cart's `CartItem`, an order line is **immutable**: once an order is
 * placed its lines (and their prices) are frozen — they are a historical record,
 * not a live basket.
 */
export class OrderItem {
  private constructor(
    private readonly _menuItemId: string,
    private readonly _name: string,
    private readonly _unitMinor: number,
    private readonly _quantity: number,
  ) {}

  static create(input: {
    menuItemId: string;
    name: string;
    unitMinor: number;
    quantity: number;
  }): OrderItem {
    return new OrderItem(
      OrderItem.assertId(input.menuItemId),
      OrderItem.normaliseName(input.name),
      OrderItem.assertUnitMinor(input.unitMinor),
      OrderItem.assertQuantity(input.quantity),
    );
  }

  /**
   * Rehydrate a line from persistence — already-valid data, so NO invariant
   * re-checks (mirrors Order.fromPersistence). Reserve `create` for the ingress
   * path where untrusted event data must be validated; using `create` here would
   * re-run creation rules and couple loading existing orders to the CURRENT rules
   * (e.g. a later-tightened cap would make a historical order unloadable).
   */
  static fromPersistence(snapshot: OrderItemSnapshot): OrderItem {
    return new OrderItem(
      snapshot.menuItemId,
      snapshot.name,
      snapshot.unitMinor,
      snapshot.quantity,
    );
  }

  get menuItemId(): string {
    return this._menuItemId;
  }
  get name(): string {
    return this._name;
  }
  get unitMinor(): number {
    return this._unitMinor;
  }
  get quantity(): number {
    return this._quantity;
  }
  /** Line subtotal in integer VND — always derived, never stored independently. */
  get lineTotalMinor(): number {
    return this._unitMinor * this._quantity;
  }

  toSnapshot(): OrderItemSnapshot {
    return {
      menuItemId: this._menuItemId,
      name: this._name,
      unitMinor: this._unitMinor,
      quantity: this._quantity,
    };
  }

  private static assertId(menuItemId: string): string {
    if (typeof menuItemId !== 'string' || menuItemId.trim().length === 0) {
      throw new InvariantViolationError('Một dòng đơn hàng phải có menuItemId.');
    }
    return menuItemId.trim();
  }

  private static assertUnitMinor(unitMinor: number): number {
    if (!Number.isInteger(unitMinor)) {
      throw new InvariantViolationError(
        'Đơn giá (unitMinor) phải là số nguyên theo đơn vị nhỏ nhất (VND).',
      );
    }
    if (unitMinor < 0) {
      throw new InvariantViolationError('Đơn giá (unitMinor) không được âm.');
    }
    if (unitMinor > MAX_MONEY_MINOR) {
      throw new InvariantViolationError(
        `Đơn giá (unitMinor) vượt mức cho phép (tối đa ${MAX_MONEY_MINOR}).`,
      );
    }
    return unitMinor;
  }

  private static assertQuantity(quantity: number): number {
    if (!Number.isInteger(quantity)) {
      throw new InvariantViolationError('Số lượng (quantity) phải là số nguyên.');
    }
    if (quantity < 1) {
      throw new InvariantViolationError('Số lượng (quantity) phải lớn hơn 0.');
    }
    if (quantity > MAX_LINE_QUANTITY) {
      throw new InvariantViolationError(
        `Số lượng mỗi món không được vượt quá ${MAX_LINE_QUANTITY}.`,
      );
    }
    return quantity;
  }

  private static normaliseName(name: string): string {
    const trimmed = (name ?? '').trim();
    if (trimmed.length === 0) {
      throw new InvariantViolationError('Tên món không được rỗng.');
    }
    return trimmed;
  }
}
