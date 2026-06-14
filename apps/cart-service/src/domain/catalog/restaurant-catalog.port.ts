/** Authoritative facts about a menu item that the cart context needs. */
export interface CatalogMenuItem {
  menuItemId: string;
  restaurantId: string;
  name: string;
  /** Authoritative unit price in integer VND (the cart never trusts client money). */
  unitMinor: number;
  isAvailable: boolean;
}

/**
 * Outbound PORT: the cart context asks the restaurant context for the
 * authoritative facts about a menu item (name + price + availability) instead of
 * trusting whatever the client posts. Abstract class so it doubles as a DI
 * token; the concrete HTTP adapter lives in the infrastructure layer.
 */
export abstract class RestaurantCatalogPort {
  /**
   * Resolve one item within a restaurant.
   * @returns the item, or `null` if that restaurant has no such item.
   * @throws if the restaurant service is unreachable / errors (caller → 503).
   */
  abstract findMenuItem(
    restaurantId: string,
    menuItemId: string,
  ): Promise<CatalogMenuItem | null>;
}
