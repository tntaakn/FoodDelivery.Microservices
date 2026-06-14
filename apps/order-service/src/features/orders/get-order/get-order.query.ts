/** Fetch a single order by id, scoped to its owning customer. */
export class GetOrderQuery {
  constructor(
    public readonly orderId: string,
    public readonly customerId: string,
  ) {}
}
