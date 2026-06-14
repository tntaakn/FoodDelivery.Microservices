import { InvariantViolationError } from '../shared/domain.error';

export interface MenuItemProps {
  id: string;
  menuId: string;
  name: string;
  description: string | null;
  priceMinor: number;
  isAvailable: boolean;
}

/**
 * MenuItem aggregate root (món ăn) — the canonical "rich domain" example.
 *
 * Note `updatePrice`: callers do NOT do `item.price = 50`. They call
 * `item.updatePrice(50)`, and the invariant ("price must be a non-negative
 * integer in minor units") is enforced INSIDE the domain — it cannot be
 * bypassed. Pure TypeScript: no Prisma, no NestJS.
 */
export class MenuItem {
  private constructor(private props: MenuItemProps) {}

  static create(input: {
    id: string;
    menuId: string;
    name: string;
    description?: string | null;
    priceMinor: number;
    isAvailable?: boolean;
  }): MenuItem {
    if (!input.menuId || input.menuId.trim().length === 0) {
      throw new InvariantViolationError('A menu item must belong to a menu.');
    }
    return new MenuItem({
      id: input.id,
      menuId: input.menuId,
      name: MenuItem.normaliseName(input.name),
      description: MenuItem.normaliseDescription(input.description),
      priceMinor: MenuItem.assertValidPrice(input.priceMinor),
      isAvailable: input.isAvailable ?? true,
    });
  }

  static fromPersistence(props: MenuItemProps): MenuItem {
    return new MenuItem({ ...props });
  }

  /** Business operation: change the price, enforcing the money invariant. */
  updatePrice(newPriceMinor: number): void {
    this.props.priceMinor = MenuItem.assertValidPrice(newPriceMinor);
  }

  rename(name: string): void {
    this.props.name = MenuItem.normaliseName(name);
  }

  describe(description: string | null): void {
    this.props.description = MenuItem.normaliseDescription(description);
  }

  markUnavailable(): void {
    this.props.isAvailable = false;
  }

  markAvailable(): void {
    this.props.isAvailable = true;
  }

  private static assertValidPrice(priceMinor: number): number {
    if (!Number.isInteger(priceMinor)) {
      throw new InvariantViolationError(
        'Price (priceMinor) must be an integer amount in minor units (VND).',
      );
    }
    if (priceMinor < 0) {
      throw new InvariantViolationError('Price (priceMinor) must not be negative.');
    }
    return priceMinor;
  }

  private static normaliseName(name: string): string {
    const trimmed = (name ?? '').trim();
    if (trimmed.length === 0) {
      throw new InvariantViolationError('Menu item name must not be empty.');
    }
    return trimmed;
  }

  private static normaliseDescription(value: string | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }

  get id(): string {
    return this.props.id;
  }
  get menuId(): string {
    return this.props.menuId;
  }
  get name(): string {
    return this.props.name;
  }
  get description(): string | null {
    return this.props.description;
  }
  get priceMinor(): number {
    return this.props.priceMinor;
  }
  get isAvailable(): boolean {
    return this.props.isAvailable;
  }
}
