/** Command: add (or merge) a menu item into the user's cart. */
export class AddItemToCartCommand {
  constructor(
    public readonly userId: string,
    public readonly restaurantId: string,
    public readonly menuItemId: string,
    public readonly quantity: number,
  ) {}
}
