/**
 * Sweep command: cancel orders left `PENDING` payment for longer than
 * `timeoutMs` (a VNPay checkout whose IPN never arrived). Bounded by `batchSize`.
 */
export class ExpirePendingPaymentsCommand {
  constructor(
    public readonly timeoutMs: number,
    public readonly batchSize: number,
  ) {}
}
