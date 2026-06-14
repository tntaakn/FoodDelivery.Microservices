import type { Cart } from '../../domain/cart/cart.entity';

/** One cart line as returned to the client (includes the derived line subtotal). */
export interface CartItemView {
  menuItemId: string;
  name: string;
  unitMinor: number;
  quantity: number;
  lineTotalMinor: number;
}

/** The cart read model returned by get-cart and by the mutating commands. */
export interface CartView {
  restaurantId: string | null;
  items: CartItemView[];
  totalMinor: number;
}

/** Project the Cart aggregate into the client-facing read shape. */
export function toCartView(cart: Cart): CartView {
  return {
    restaurantId: cart.restaurantId,
    items: cart.items.map((item) => ({
      menuItemId: item.menuItemId,
      name: item.name,
      unitMinor: item.unitMinor,
      quantity: item.quantity,
      lineTotalMinor: item.lineTotalMinor,
    })),
    totalMinor: cart.totalMinor,
  };
}
