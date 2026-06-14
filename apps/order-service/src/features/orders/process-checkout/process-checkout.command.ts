import type { CartCheckoutEvent } from '@food-delivery/shared-events';

/** Carries a consumed CartCheckoutEvent into the application layer for handling. */
export class ProcessCheckoutCommand {
  constructor(public readonly event: CartCheckoutEvent) {}
}
