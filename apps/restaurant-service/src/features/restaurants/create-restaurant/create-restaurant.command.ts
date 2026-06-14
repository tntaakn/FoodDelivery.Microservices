/** Command (write intent): create a new restaurant. Dispatched onto the CommandBus. */
export class CreateRestaurantCommand {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly address: string | null,
    public readonly phone: string | null,
  ) {}
}
