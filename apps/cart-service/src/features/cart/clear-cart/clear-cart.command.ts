/** Command: empty the user's cart entirely. */
export class ClearCartCommand {
  constructor(public readonly userId: string) {}
}
