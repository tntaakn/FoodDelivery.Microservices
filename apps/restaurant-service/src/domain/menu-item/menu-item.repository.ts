import type { OutboxMessageInput } from '@food-delivery/shared-messaging';
import { MenuItem } from './menu-item.entity';

/** Port for persisting the MenuItem aggregate (doubles as a NestJS DI token). */
export abstract class MenuItemRepository {
  /**
   * Persist the item. When `outbox` events are supplied they are written in the
   * SAME transaction (transactional outbox) so a `menu.item.updated` event can
   * never be lost relative to the price/availability change.
   */
  abstract save(item: MenuItem, outbox?: OutboxMessageInput[]): Promise<void>;
  abstract findById(id: string): Promise<MenuItem | null>;
}
