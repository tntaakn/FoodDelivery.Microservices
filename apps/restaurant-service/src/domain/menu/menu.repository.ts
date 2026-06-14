import { Menu } from './menu.entity';

/** Port for persisting the Menu aggregate (doubles as a NestJS DI token). */
export abstract class MenuRepository {
  abstract save(menu: Menu): Promise<void>;
  abstract findById(id: string): Promise<Menu | null>;
}
