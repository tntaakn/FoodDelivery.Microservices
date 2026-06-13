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
  /** Unit price in minor units (e.g. VND) to avoid floating-point money bugs. */
  unitMinor: number;
  quantity: number;
}
