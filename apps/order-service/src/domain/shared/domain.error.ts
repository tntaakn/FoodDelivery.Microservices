/**
 * Base class for every business-rule violation raised by the domain layer.
 *
 * The domain is framework-agnostic, so it must NOT throw NestJS HTTP exceptions.
 * It throws `DomainError` (and subclasses); the HTTP edge translates these into
 * status codes via `DomainExceptionFilter` (see `src/common/filters`).
 */
export abstract class DomainError extends Error {
  protected constructor(message: string) {
    super(message);
    // Restore the prototype chain (TS target ES2022 + extending built-in Error).
    this.name = new.target.name;
  }
}

/** A value supplied to the domain failed an invariant check (maps to HTTP 400). */
export class InvariantViolationError extends DomainError {
  constructor(message: string) {
    super(message);
  }
}

/**
 * An order was asked to move to a status that the lifecycle state machine
 * forbids (e.g. COMPLETED → COOKING). It's a conflict with the current state,
 * not a malformed request ⇒ maps to HTTP 409 Conflict.
 */
export class IllegalStateTransitionError extends DomainError {
  constructor(message: string) {
    super(message);
  }
}
