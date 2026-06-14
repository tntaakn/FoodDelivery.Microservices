import { Controller, Delete, Param } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import type { CartView } from '../cart-view';
import { RemoveCartItemCommand } from './remove-cart-item.command';

@Controller('cart')
export class RemoveCartItemController {
  constructor(private readonly commandBus: CommandBus) {}

  @Delete('items/:menuItemId')
  async remove(
    @CurrentUserId() userId: string,
    @Param('menuItemId') menuItemId: string,
  ): Promise<CartView> {
    return this.commandBus.execute(
      new RemoveCartItemCommand(userId, menuItemId),
    );
  }
}
