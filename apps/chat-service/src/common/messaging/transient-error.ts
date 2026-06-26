import { ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Prisma error codes that signal a recoverable connection/availability fault
 * (worth a delayed retry). Everything else is a deterministic, poison failure.
 * See https://www.prisma.io/docs/orm/reference/error-reference.
 */
const TRANSIENT_DB_CODES = new Set<string>([
  'P1001', // can't reach database server
  'P1002', // database server reached but timed out
  'P1008', // operations timed out
  'P1017', // server has closed the connection
  'P2024', // timed out fetching a connection from the pool
]);

/**
 * True only for recoverable infrastructure faults. A transient fault is retried
 * with backoff; anything else (broken invariant, malformed payload, deterministic
 * DB rejection) is poison and is parked in the DLQ instead of looping forever.
 */
export function isTransientDbError(error: unknown): boolean {
  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError ||
    error instanceof ServiceUnavailableException
  ) {
    return true;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return TRANSIENT_DB_CODES.has(error.code);
  }
  return false;
}
