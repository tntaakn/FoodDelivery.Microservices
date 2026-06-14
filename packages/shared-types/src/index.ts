/**
 * Shared types & enums used across services.
 * Keep this package framework-agnostic (no NestJS / Prisma imports).
 */

/** Order lifecycle, mirrored by the order-service Prisma enum. */
export enum OrderStatus {
  PENDING = 'PENDING',
  COOKING = 'COOKING',
  DELIVERING = 'DELIVERING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

/** A line item shared between cart checkout and order creation. */
export interface LineItem {
  menuItemId: string;
  name: string;
  /**
   * Unit price as an integer in VND (the platform's single currency). Stored as
   * an int to avoid floating-point money bugs; VND has no sub-unit, so this is
   * whole VND. See the "Money" convention in `@food-delivery/shared-events`.
   */
  unitMinor: number;
  quantity: number;
}
