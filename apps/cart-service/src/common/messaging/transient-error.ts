import { ServiceUnavailableException } from '@nestjs/common';

/**
 * cart-service has no SQL DB; the only recoverable faults are infrastructure
 * outages (Redis down, restaurant-service unreachable) which surface as
 * `ServiceUnavailableException`. Everything else (a domain invariant violation on
 * a malformed event) is poison and is parked in the DLQ.
 */
export function isTransientCartError(error: unknown): boolean {
  return error instanceof ServiceUnavailableException;
}
