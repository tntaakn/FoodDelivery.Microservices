import type { Cart } from './cart.entity';

/**
 * Persistence PORT for the Cart aggregate (one cart per user, held in Redis).
 *
 * An abstract class so it doubles as a NestJS DI token while importing no
 * framework — the domain/application layers depend on THIS, never on `ioredis`.
 * The infrastructure layer binds it to a concrete adapter in PersistenceModule.
 */
export abstract class CartRepository {
  /**
   * Load the user's cart. Returns an EMPTY cart (never null) when none exists or
   * its TTL has expired — so callers don't special-case "no cart yet".
   */
  abstract load(userId: string): Promise<Cart>;

  /** Persist the cart, (re)applying the TTL so abandoned carts self-evict. */
  abstract save(userId: string, cart: Cart): Promise<void>;

  /** Delete the user's cart entirely (clear, or after a successful checkout). */
  abstract delete(userId: string): Promise<void>;

  /**
   * Every user id that currently has a (non-expired) cart. Used by the
   * `menu.item.updated` consumer to find which carts may need revalidation.
   * (Demo-scale SCAN; a per-item secondary index would scale better.)
   */
  abstract allUserIds(): Promise<string[]>;
}
