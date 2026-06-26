import type { LineItem } from '@food-delivery/shared-types';
import { InvariantViolationError } from '../shared/domain.error';
import { CartItem, type CartItemSnapshot } from './cart-item';

/** Plain, serializable shape of a whole cart (what gets stored as JSON in Redis). */
export interface CartSnapshot {
  /** The single restaurant this cart is locked to, or null when the cart is empty. */
  restaurantId: string | null;
  items: CartItemSnapshot[];
}

/**
 * Cart aggregate root — one cart per authenticated user, held in Redis.
 *
 * Rich domain: the two business rules live HERE, not in the handlers, so they
 * cannot be bypassed:
 *  1. **Single-restaurant rule** — every item in a cart must belong to the same
 *     restaurant (you can't mix a pho place and a pizza place in one order).
 *  2. **Server-authoritative total** — `totalMinor` is always derived from the
 *     line items; a client-supplied total is never trusted.
 *
 * Pure TypeScript: no NestJS, no Redis, no `ioredis` import.
 */
export class Cart {
  private constructor(
    private _restaurantId: string | null,
    private readonly _items: CartItem[],
  ) {}

  /** A brand-new, empty cart (what `load` returns when none exists / TTL expired). */
  static empty(): Cart {
    return new Cart(null, []);
  }

  /** Rehydrate from the persisted Redis snapshot. */
  static fromSnapshot(snapshot: CartSnapshot): Cart {
    return new Cart(
      snapshot.restaurantId,
      snapshot.items.map((item) => CartItem.fromSnapshot(item)),
    );
  }

  get restaurantId(): string | null {
    return this._restaurantId;
  }
  get items(): readonly CartItem[] {
    return this._items;
  }
  get isEmpty(): boolean {
    return this._items.length === 0;
  }
  /** Grand total in integer VND — always derived from the lines (Bước 4.3). */
  get totalMinor(): number {
    return this._items.reduce((sum, item) => sum + item.lineTotalMinor, 0);
  }

  /**
   * Add `quantity` of an item, using its AUTHORITATIVE name + unit price (these
   * come from restaurant-service, never from the client). Enforces the
   * single-restaurant rule and merges into an existing line if present.
   */
  addItem(input: {
    restaurantId: string;
    menuItemId: string;
    name: string;
    unitMinor: number;
    quantity: number;
  }): void {
    // Returns the normalized id; we store + compare the SAME trimmed value so the
    // cart's restaurant lock can never drift on whitespace.
    const restaurantId = this.assertSameRestaurant(input.restaurantId);

    const existing = this._items.find(
      (item) => item.menuItemId === input.menuItemId,
    );
    if (existing) {
      // Adopt the latest price/name, then merge quantities (the cap is re-checked).
      existing.refresh(input.name, input.unitMinor);
      existing.increaseBy(input.quantity);
      return;
    }

    this._items.push(
      CartItem.create({
        menuItemId: input.menuItemId,
        name: input.name,
        unitMinor: input.unitMinor,
        quantity: input.quantity,
      }),
    );
    // First item locks the cart to its restaurant.
    this._restaurantId = restaurantId;
  }

  /** Remove a line. Throws if it isn't in the cart; empties → unlock restaurant. */
  removeItem(menuItemId: string): void {
    const index = this._items.findIndex((item) => item.menuItemId === menuItemId);
    if (index === -1) {
      throw new InvariantViolationError(
        `Món '${menuItemId}' không có trong giỏ hàng.`,
      );
    }
    this._items.splice(index, 1);
    if (this._items.length === 0) {
      this._restaurantId = null;
    }
  }

  /** Empty the cart entirely. */
  clear(): void {
    this._items.length = 0;
    this._restaurantId = null;
  }

  /**
   * React to a `menu.item.updated` event from restaurant-service. If this cart
   * holds the item:
   *  - became unavailable → remove the line (it can no longer be ordered), and
   *  - price changed       → adopt the new authoritative unit price.
   * Returns true when the cart actually changed (so callers skip a no-op save).
   * Keeping this in the aggregate means the reaction obeys the same invariants as
   * any other cart mutation (single-restaurant lock, server-authoritative price).
   */
  applyMenuItemUpdate(
    menuItemId: string,
    newUnitMinor: number,
    isAvailable: boolean,
  ): boolean {
    const existing = this._items.find((item) => item.menuItemId === menuItemId);
    if (!existing) return false;

    if (!isAvailable) {
      this.removeItem(menuItemId);
      return true;
    }
    if (existing.unitMinor !== newUnitMinor) {
      existing.refresh(existing.name, newUnitMinor);
      return true;
    }
    return false;
  }

  /** Project the lines into the cross-service `LineItem[]` contract for events. */
  toLineItems(): LineItem[] {
    return this._items.map((item) => ({
      menuItemId: item.menuItemId,
      name: item.name,
      unitMinor: item.unitMinor,
      quantity: item.quantity,
    }));
  }

  toSnapshot(): CartSnapshot {
    return {
      restaurantId: this._restaurantId,
      items: this._items.map((item) => item.toSnapshot()),
    };
  }

  private assertSameRestaurant(restaurantId: string): string {
    if (typeof restaurantId !== 'string' || restaurantId.trim().length === 0) {
      throw new InvariantViolationError('Món ăn phải thuộc về một nhà hàng.');
    }
    const normalised = restaurantId.trim();
    if (this._restaurantId !== null && this._restaurantId !== normalised) {
      throw new InvariantViolationError(
        'Chỉ được đặt món cùng một nhà hàng. Hãy xoá giỏ hàng hiện tại trước khi đặt từ nhà hàng khác.',
      );
    }
    return normalised;
  }
}
