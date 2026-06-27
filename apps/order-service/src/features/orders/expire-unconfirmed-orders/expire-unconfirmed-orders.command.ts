/**
 * Sweep command: cancel orders left `CONFIRMING` (placed/paid but never accepted
 * by the restaurant) for longer than `timeoutMs`. Bounded by `batchSize`.
 */
export class ExpireUnconfirmedOrdersCommand {
  constructor(
    public readonly timeoutMs: number,
    public readonly batchSize: number,
  ) {}
}
