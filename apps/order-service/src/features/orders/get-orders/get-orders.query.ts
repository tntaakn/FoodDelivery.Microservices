/** List the orders belonging to one customer (most recent first). */
export class GetOrdersQuery {
  constructor(public readonly customerId: string) {}
}
