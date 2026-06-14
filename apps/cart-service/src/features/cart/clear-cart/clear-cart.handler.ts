import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { CartRepository } from '../../../domain/cart/cart.repository';
import { ClearCartCommand } from './clear-cart.command';

@CommandHandler(ClearCartCommand)
export class ClearCartHandler implements ICommandHandler<ClearCartCommand, void> {
  constructor(private readonly carts: CartRepository) {}

  async execute(command: ClearCartCommand): Promise<void> {
    // Just drop the Redis key — simplest and atomic (no load/clear/save round-trip).
    // Deleting a missing key is a no-op, so this is naturally idempotent.
    await this.carts.delete(command.userId);
  }
}
