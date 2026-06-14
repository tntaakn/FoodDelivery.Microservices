/** Command: change the price of an existing menu item (within its menu/restaurant). */
export class UpdateMenuPriceCommand {
  constructor(
    public readonly restaurantId: string,
    public readonly menuId: string,
    public readonly menuItemId: string,
    public readonly priceMinor: number,
  ) {}
}
