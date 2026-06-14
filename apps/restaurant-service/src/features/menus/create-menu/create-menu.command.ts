/** Command: create a new menu (thực đơn) under a restaurant. */
export class CreateMenuCommand {
  constructor(
    public readonly id: string,
    public readonly restaurantId: string,
    public readonly name: string,
  ) {}
}
