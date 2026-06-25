export class ListConversationsQuery {
  constructor(
    public readonly userId: string,
    public readonly roles: string[],
    public readonly orderId?: string,
    public readonly restaurantId?: string,
  ) {}
}
