import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { CatalogModule } from '../../infrastructure/catalog/catalog.module';
import { MessagingModule } from '../../infrastructure/messaging/messaging.module';
import { PersistenceModule } from '../../infrastructure/persistence/persistence.module';
import { AddItemToCartController } from './add-item-to-cart/add-item-to-cart.controller';
import { AddItemToCartHandler } from './add-item-to-cart/add-item-to-cart.handler';
import { ApplyMenuItemUpdateController } from './apply-menu-item-update/apply-menu-item-update.controller';
import { ApplyMenuItemUpdateHandler } from './apply-menu-item-update/apply-menu-item-update.handler';
import { CheckoutCartController } from './checkout-cart/checkout-cart.controller';
import { CheckoutCartHandler } from './checkout-cart/checkout-cart.handler';
import { ClearCartController } from './clear-cart/clear-cart.controller';
import { ClearCartHandler } from './clear-cart/clear-cart.handler';
import { GetCartController } from './get-cart/get-cart.controller';
import { GetCartHandler } from './get-cart/get-cart.handler';
import { RemoveCartItemController } from './remove-cart-item/remove-cart-item.controller';
import { RemoveCartItemHandler } from './remove-cart-item/remove-cart-item.handler';

@Module({
  imports: [CqrsModule, PersistenceModule, CatalogModule, MessagingModule],
  controllers: [
    GetCartController,
    AddItemToCartController,
    RemoveCartItemController,
    ClearCartController,
    CheckoutCartController,
    ApplyMenuItemUpdateController,
  ],
  providers: [
    GetCartHandler,
    AddItemToCartHandler,
    RemoveCartItemHandler,
    ClearCartHandler,
    CheckoutCartHandler,
    ApplyMenuItemUpdateHandler,
  ],
})
export class CartModule {}
