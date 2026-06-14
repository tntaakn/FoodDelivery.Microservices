/** Command: remove a single line (món) from the user's cart. */
export class RemoveCartItemCommand {
  constructor(
    public readonly userId: string,
    public readonly menuItemId: string,
  ) {}
}
