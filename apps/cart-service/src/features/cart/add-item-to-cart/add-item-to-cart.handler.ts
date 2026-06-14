import { ConflictException, NotFoundException } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { CartRepository } from '../../../domain/cart/cart.repository';
import { RestaurantCatalogPort } from '../../../domain/catalog/restaurant-catalog.port';
import { type CartView, toCartView } from '../cart-view';
import { AddItemToCartCommand } from './add-item-to-cart.command';

@CommandHandler(AddItemToCartCommand)
export class AddItemToCartHandler
  implements ICommandHandler<AddItemToCartCommand, CartView>
{
  constructor(
    private readonly catalog: RestaurantCatalogPort,
    private readonly carts: CartRepository,
  ) {}

  async execute(command: AddItemToCartCommand): Promise<CartView> {
    // 1) Resolve the AUTHORITATIVE name + unit price from restaurant-service —
    //    the cart never trusts client-supplied money (Bước 4.3).
    const item = await this.catalog.findMenuItem(
      command.restaurantId,
      command.menuItemId,
    );
    if (!item) {
      throw new NotFoundException(
        `Món '${command.menuItemId}' không tồn tại trong nhà hàng '${command.restaurantId}'.`,
      );
    }
    if (!item.isAvailable) {
      throw new ConflictException('Món ăn hiện không khả dụng để đặt.');
    }

    // 2) Apply to the cart. The aggregate enforces the single-restaurant rule and
    //    merges the quantity; the total is recomputed from the lines on save/read.
    const cart = await this.carts.load(command.userId);
    cart.addItem({
      restaurantId: item.restaurantId,
      menuItemId: item.menuItemId,
      name: item.name,
      unitMinor: item.unitMinor,
      quantity: command.quantity,
    });
    await this.carts.save(command.userId, cart);

    return toCartView(cart);
  }
}
