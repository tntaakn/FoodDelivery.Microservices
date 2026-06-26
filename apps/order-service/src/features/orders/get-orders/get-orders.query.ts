/** List the orders belonging to one customer (most recent first), one page. */
export class GetOrdersQuery {
  constructor(
    public readonly customerId: string,
    /** Page size (already clamped to [1, ORDERS_PAGE_MAX] by the controller). */
    public readonly limit: number,
    /** Keyset cursor: the `id` of the last order from the previous page. */
    public readonly cursor?: string,
  ) {}
}
