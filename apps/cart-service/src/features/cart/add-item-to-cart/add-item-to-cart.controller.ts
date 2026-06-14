import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import type { CartView } from '../cart-view';
import { AddItemToCartCommand } from './add-item-to-cart.command';
import { AddItemToCartDto } from './add-item-to-cart.dto';

@Controller('cart')
export class AddItemToCartController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post('items')
  @HttpCode(HttpStatus.OK)
  async addItem(
    @CurrentUserId() userId: string,
    @Body() dto: AddItemToCartDto,
  ): Promise<CartView> {
    return this.commandBus.execute(
      new AddItemToCartCommand(
        userId,
        dto.restaurantId,
        dto.menuItemId,
        dto.quantity,
      ),
    );
  }
}
