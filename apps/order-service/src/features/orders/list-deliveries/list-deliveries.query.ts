/** Which slice of the shipper board to read. */
export type DeliveryScope = 'available' | 'mine';

/**
 * List orders visible to the shipper board, server-side filtered to one scope so
 * the response is always bounded:
 *  - `available`: unassigned COOKING orders any shipper can still claim.
 *  - `mine`: orders assigned to THIS shipper (COOKING + DELIVERING).
 */
export class ListDeliveriesQuery {
  constructor(
    public readonly shipperId: string,
    public readonly scope: DeliveryScope,
  ) {}
}
