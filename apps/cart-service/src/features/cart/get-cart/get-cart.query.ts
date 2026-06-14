/** Query: read the authenticated user's current cart. */
export class GetCartQuery {
  constructor(public readonly userId: string) {}
}
