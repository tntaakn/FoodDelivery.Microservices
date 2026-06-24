/** List all orders for one restaurant, most recent first. */
export class ListOrdersByRestaurantQuery {
  constructor(public readonly restaurantId: string) {}
}
