/** Command: toggle whether a menu item can be sold. */
export class UpdateMenuAvailabilityCommand {
  constructor(
    public readonly restaurantId: string,
    public readonly menuId: string,
    public readonly menuItemId: string,
    public readonly isAvailable: boolean,
  ) {}
}
