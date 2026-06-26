import { Logger } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { CartRepository } from '../../../domain/cart/cart.repository';
import { ApplyMenuItemUpdateCommand } from './apply-menu-item-update.command';

/**
 * Consumer of `menu.item.updated` (the flow that was defined in shared-events but
 * left unwired). For every cart that holds the changed item, the Cart aggregate
 * either drops the line (item went unavailable) or adopts the new authoritative
 * price. Idempotent by construction: re-applying the same price/availability is a
 * no-op, so a redelivery changes nothing.
 */
@CommandHandler(ApplyMenuItemUpdateCommand)
export class ApplyMenuItemUpdateHandler
  implements ICommandHandler<ApplyMenuItemUpdateCommand, void>
{
  private readonly logger = new Logger(ApplyMenuItemUpdateHandler.name);

  constructor(private readonly carts: CartRepository) {}

  async execute(command: ApplyMenuItemUpdateCommand): Promise<void> {
    const { event } = command;
    const userIds = await this.carts.allUserIds();

    let affected = 0;
    for (const userId of userIds) {
      const cart = await this.carts.load(userId);
      const changed = cart.applyMenuItemUpdate(
        event.menuItemId,
        event.newUnitMinor,
        event.isAvailable,
      );
      if (changed) {
        await this.carts.save(userId, cart);
        affected += 1;
      }
    }

    if (affected > 0) {
      this.logger.log(
        `Áp dụng menu.item.updated (item ${event.menuItemId}, available=${event.isAvailable}, ` +
          `giá ${event.newUnitMinor}) cho ${affected} giỏ hàng.`,
      );
    }
  }
}
