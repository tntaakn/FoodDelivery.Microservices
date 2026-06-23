import type { PaymentCompletedEvent } from '@food-delivery/shared-events';

/** Carries a consumed PaymentCompletedEvent into the application layer. */
export class ProcessPaymentCompletedCommand {
  constructor(public readonly event: PaymentCompletedEvent) {}
}
