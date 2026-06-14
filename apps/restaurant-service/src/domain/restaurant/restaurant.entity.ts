import { InvariantViolationError } from '../shared/domain.error';

export interface RestaurantProps {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
}

/**
 * Restaurant aggregate root (nhà hàng).
 *
 * A RICH domain entity: state changes go through behaviour methods that enforce
 * invariants, never through raw property assignment. This class imports NOTHING
 * from Prisma or NestJS — it is pure, independently testable TypeScript.
 */
export class Restaurant {
  private constructor(private props: RestaurantProps) {}

  /** Create a brand-new restaurant (the `id` is allocated by the caller). */
  static create(input: {
    id: string;
    name: string;
    address?: string | null;
    phone?: string | null;
  }): Restaurant {
    const name = Restaurant.normaliseName(input.name);
    return new Restaurant({
      id: input.id,
      name,
      address: Restaurant.normaliseOptional(input.address),
      phone: Restaurant.normaliseOptional(input.phone),
      isActive: true,
    });
  }

  /** Reconstitute an entity from persisted data (used by the mapper). */
  static fromPersistence(props: RestaurantProps): Restaurant {
    return new Restaurant({ ...props });
  }

  rename(name: string): void {
    this.props.name = Restaurant.normaliseName(name);
  }

  deactivate(): void {
    this.props.isActive = false;
  }

  activate(): void {
    this.props.isActive = true;
  }

  private static normaliseName(name: string): string {
    const trimmed = (name ?? '').trim();
    if (trimmed.length === 0) {
      throw new InvariantViolationError('Restaurant name must not be empty.');
    }
    return trimmed;
  }

  private static normaliseOptional(value: string | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }

  get id(): string {
    return this.props.id;
  }
  get name(): string {
    return this.props.name;
  }
  get address(): string | null {
    return this.props.address;
  }
  get phone(): string | null {
    return this.props.phone;
  }
  get isActive(): boolean {
    return this.props.isActive;
  }
}
