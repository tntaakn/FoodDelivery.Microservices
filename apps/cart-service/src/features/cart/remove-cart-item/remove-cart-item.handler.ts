import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { CartRepository } from '../../../domain/cart/cart.repository';
import { type CartView, toCartView } from '../cart-view';
import { RemoveCartItemCommand } from './remove-cart-item.command';

@CommandHandler(RemoveCartItemCommand)
export class RemoveCartItemHandler
  implements ICommandHandler<RemoveCartItemCommand, CartView>
{
  constructor(private readonly carts: CartRepository) {}

  async execute(command: RemoveCartItemCommand): Promise<CartView> {
    const cart = await this.carts.load(command.userId);
    cart.removeItem(command.menuItemId); // throws (→ 400) if not in the cart
    await this.carts.save(command.userId, cart);
    return toCartView(cart);
  }
}
