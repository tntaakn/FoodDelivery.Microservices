/** Query: list a restaurant's menus, each with its items (the read model). */
export class GetMenusQuery {
  constructor(public readonly restaurantId: string) {}
}
