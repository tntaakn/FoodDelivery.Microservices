import type { Request } from 'express';

/**
 * The verified JWT payload. `sub` is the canonical user id (standard JWT claim);
 * `email` / `roles` are optional and only forwarded downstream when present.
 */
export interface JwtUser {
  /** Subject — the authenticated user id. */
  sub: string;
  email?: string;
  roles?: string[];
  /**
   * The restaurant this user owns/operates (Keycloak `restaurant_id` claim).
   * Forwarded downstream as `x-restaurant-id` for restaurant resource-ownership.
   */
  restaurantId?: string;
  [claim: string]: unknown;
}

/** An Express request after the JWT middleware has attached the verified user. */
export type AuthedRequest = Request & { user?: JwtUser };
