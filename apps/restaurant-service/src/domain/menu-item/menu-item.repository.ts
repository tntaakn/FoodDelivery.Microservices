import { MenuItem } from './menu-item.entity';

/** Port for persisting the MenuItem aggregate (doubles as a NestJS DI token). */
export abstract class MenuItemRepository {
  abstract save(item: MenuItem): Promise<void>;
  abstract findById(id: string): Promise<MenuItem | null>;
}
