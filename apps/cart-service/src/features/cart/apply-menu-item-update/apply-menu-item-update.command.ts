import type { MenuItemUpdatedEvent } from '@food-delivery/shared-events';

/** Revalidate every cart against a menu item's new price/availability. */
export class ApplyMenuItemUpdateCommand {
  constructor(public readonly event: MenuItemUpdatedEvent) {}
}
