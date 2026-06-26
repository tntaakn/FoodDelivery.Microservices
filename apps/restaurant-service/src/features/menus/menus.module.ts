import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { MessagingModule } from '../../infrastructure/messaging/messaging.module';
import { PersistenceModule } from '../../infrastructure/persistence/persistence.module';
import { CreateMenuItemController } from './create-menu-item/create-menu-item.controller';
import { CreateMenuItemHandler } from './create-menu-item/create-menu-item.handler';
import { CreateMenuController } from './create-menu/create-menu.controller';
import { CreateMenuHandler } from './create-menu/create-menu.handler';
import { GetMenusController } from './get-menus/get-menus.controller';
import { GetMenusHandler } from './get-menus/get-menus.handler';
import { UpdateMenuAvailabilityController } from './update-menu-availability/update-menu-availability.controller';
import { UpdateMenuAvailabilityHandler } from './update-menu-availability/update-menu-availability.handler';
import { UpdateMenuPriceController } from './update-menu-price/update-menu-price.controller';
import { UpdateMenuPriceHandler } from './update-menu-price/update-menu-price.handler';

@Module({
  imports: [CqrsModule, PersistenceModule, MessagingModule],
  controllers: [
    CreateMenuController,
    CreateMenuItemController,
    UpdateMenuPriceController,
    UpdateMenuAvailabilityController,
    GetMenusController,
  ],
  providers: [
    CreateMenuHandler,
    CreateMenuItemHandler,
    UpdateMenuPriceHandler,
    UpdateMenuAvailabilityHandler,
    GetMenusHandler,
  ],
})
export class MenusModule {}
