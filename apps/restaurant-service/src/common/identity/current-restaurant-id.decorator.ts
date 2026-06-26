import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';

/** The trusted restaurant-ownership header the API gateway injects from the token. */
export const RESTAURANT_ID_HEADER = 'x-restaurant-id';

/**
 * Resolves the restaurant a `restaurant`-role user owns, from the gateway-injected
 * `x-restaurant-id` header (sourced from the Keycloak `restaurant_id` token claim).
 *
 * TRUST BOUNDARY: like `x-user-id`, this is injected ONLY by the gateway after JWT
 * verification (any client-sent copy is stripped). It is the basis for restaurant
 * resource-ownership: an operator may mutate a restaurant's menu only when this
 * equals the `:restaurantId` in the route. Returns null when absent.
 */
export const CurrentRestaurantId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | null => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const raw = request.headers[RESTAURANT_ID_HEADER];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== 'string' || value.trim().length === 0) return null;
    return value.trim();
  },
);
