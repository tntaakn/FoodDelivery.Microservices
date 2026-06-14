import { InvariantViolationError } from '../shared/domain.error';

export interface MenuProps {
  id: string;
  restaurantId: string;
  name: string;
}

/**
 * Menu aggregate root (thực đơn) — e.g. "Breakfast", "Dinner".
 * Belongs to a Restaurant (referenced by id, not by object: aggregates reference
 * each other by identity to keep boundaries small). Pure domain — no framework.
 */
export class Menu {
  private constructor(private props: MenuProps) {}

  static create(input: { id: string; restaurantId: string; name: string }): Menu {
    if (!input.restaurantId || input.restaurantId.trim().length === 0) {
      throw new InvariantViolationError('A menu must belong to a restaurant.');
    }
    return new Menu({
      id: input.id,
      restaurantId: input.restaurantId,
      name: Menu.normaliseName(input.name),
    });
  }

  static fromPersistence(props: MenuProps): Menu {
    return new Menu({ ...props });
  }

  rename(name: string): void {
    this.props.name = Menu.normaliseName(name);
  }

  private static normaliseName(name: string): string {
    const trimmed = (name ?? '').trim();
    if (trimmed.length === 0) {
      throw new InvariantViolationError('Menu name must not be empty.');
    }
    return trimmed;
  }

  get id(): string {
    return this.props.id;
  }
  get restaurantId(): string {
    return this.props.restaurantId;
  }
  get name(): string {
    return this.props.name;
  }
}
