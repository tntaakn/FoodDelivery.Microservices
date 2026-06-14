/** Command: add a new menu item (món ăn) to a menu under a restaurant. */
export class CreateMenuItemCommand {
  constructor(
    public readonly id: string,
    public readonly restaurantId: string,
    public readonly menuId: string,
    public readonly name: string,
    public readonly description: string | null,
    public readonly priceMinor: number,
    public readonly isAvailable: boolean,
  ) {}
}
