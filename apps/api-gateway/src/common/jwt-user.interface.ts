import type { Request } from 'express';

/**
 * The verified JWT payload. `sub` is the canonical user id (standard JWT claim);
 * `email` / `roles` are optional and only forwarded downstream when present.
 */
export interface JwtUser {
  /** Subject — the authenticated user id. */
  sub: string;
  email?: string;
  roles?: string[];
  [claim: string]: unknown;
}

/** An Express request after the JWT middleware has attached the verified user. */
export type AuthedRequest = Request & { user?: JwtUser };
