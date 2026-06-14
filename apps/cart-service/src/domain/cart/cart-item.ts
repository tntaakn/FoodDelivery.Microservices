import { InvariantViolationError } from '../shared/domain.error';

/** A line cannot exceed this quantity — guards against abuse / integer overflow. */
export const MAX_LINE_QUANTITY = 100;

/** Plain, serializable shape of a cart line (what gets JSON-stringified to Redis). */
export interface CartItemSnapshot {
  menuItemId: string;
  name: string;
  /** Authoritative unit price in integer VND (resolved from restaurant-service). */
  unitMinor: number;
  quantity: number;
}

/**
 * A cart line (one menu item + how many). A rich value object: quantity and
 * price invariants are enforced INSIDE here, so a line can never hold a negative
 * quantity or a fractional price. Pure TypeScript — no NestJS, no Redis.
 */
export class CartItem {
  private constructor(
    private readonly _menuItemId: string,
    private _name: string,
    private _unitMinor: number,
    private _quantity: number,
  ) {}

  static create(input: {
    menuItemId: string;
    name: string;
    unitMinor: number;
    quantity: number;
  }): CartItem {
    return new CartItem(
      CartItem.assertId(input.menuItemId),
      CartItem.normaliseName(input.name),
      CartItem.assertUnitMinor(input.unitMinor),
      CartItem.assertQuantity(input.quantity),
    );
  }

  /** Rehydrate from the persisted Redis snapshot (already-valid data). */
  static fromSnapshot(snapshot: CartItemSnapshot): CartItem {
    return new CartItem(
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
  /** Line subtotal in integer VND — always derived, never stored from a client. */
  get lineTotalMinor(): number {
    return this._unitMinor * this._quantity;
  }

  /** Adopt the latest authoritative name + unit price (prices drift over time). */
  refresh(name: string, unitMinor: number): void {
    this._name = CartItem.normaliseName(name);
    this._unitMinor = CartItem.assertUnitMinor(unitMinor);
  }

  /** Increase the quantity, keeping the merged total within the per-line cap. */
  increaseBy(quantity: number): void {
    const delta = CartItem.assertQuantity(quantity);
    CartItem.assertQuantity(this._quantity + delta); // re-check the merged total vs the cap
    this._quantity += delta;
  }

  toSnapshot(): CartItemSnapshot {
    return {
      menuItemId: this._menuItemId,
      name: this._name,
      unitMinor: this._unitMinor,
      quantity: this._quantity,
    };
  }

  private static assertId(menuItemId: string): string {
    if (typeof menuItemId !== 'string' || menuItemId.trim().length === 0) {
      throw new InvariantViolationError('Một dòng giỏ hàng phải có menuItemId.');
    }
    return menuItemId;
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
