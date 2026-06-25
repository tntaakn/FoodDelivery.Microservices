export class GetMyOrdersQuery {
  constructor(
    readonly userId: string,
    readonly limit: number,
  ) {}
}
