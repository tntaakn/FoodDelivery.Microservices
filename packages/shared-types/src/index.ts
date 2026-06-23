/**
 * Shared types & enums used across services.
 * Keep this package framework-agnostic (no NestJS / Prisma imports).
 */

/**
 * Order lifecycle, mirrored by the order-service Prisma enum.
 *
 * Declared as a `const` object + union type rather than a TS `enum` on purpose:
 * these shared packages are consumed as raw `.ts` SOURCE (see package.json
 * `exports` → `src/index.ts`), and a runtime consumer loads them through Node's
 * type-stripping loader, which rejects `enum` (it needs code generation). A
 * `const` object is plain JS after stripping, yet still gives callers both a
 * value (`OrderStatus.PENDING`) and a type (`status: OrderStatus`) under one name.
 */
export const OrderStatus = {
  PENDING: 'PENDING',
  COOKING: 'COOKING',
  DELIVERING: 'DELIVERING',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;

export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

/** Payment method chosen by the customer at checkout. */
export const PaymentMethod = {
  COD: 'COD',
  VNPAY: 'VNPAY',
} as const;

export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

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
