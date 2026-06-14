import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NextFunction, Response } from 'express';
import type { AuthedRequest, JwtUser } from '../jwt-user.interface';

/**
 * Verifies the `Authorization: Bearer <token>` header and attaches the decoded
 * payload to `req.user`. Only mounted on PROTECTED routes (see AppModule).
 *
 * We respond with 401 directly instead of throwing an HttpException: exceptions
 * thrown from NestJS middleware do not reliably reach the global exception
 * filter (middleware runs ahead of the router pipeline), so a direct response
 * is the deterministic choice for an edge gateway.
 */
@Injectable()
export class JwtAuthMiddleware implements NestMiddleware {
  private readonly logger = new Logger(JwtAuthMiddleware.name);

  constructor(private readonly jwt: JwtService) {}

  use(req: AuthedRequest, res: Response, next: NextFunction): void {
    const header = req.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
      this.unauthorized(res, 'Missing or malformed Authorization header.');
      return;
    }

    const token = header.slice('Bearer '.length).trim();

    let payload: unknown;
    try {
      payload = this.jwt.verify(token);
    } catch {
      // Don't leak the verify error detail to the client.
      this.unauthorized(res, 'Invalid or expired token.');
      return;
    }

    // jwt.verify is typed loosely (it can even return a string). Validate the
    // shape at the trust boundary BEFORE we stamp this identity onto x-user-*
    // headers downstream — a missing/malformed claim must be a clean 401, never
    // an undefined value that later crashes the proxy's setHeader.
    const user = this.toJwtUser(payload);
    if (!user) {
      this.unauthorized(res, 'Token payload is missing required claims.');
      return;
    }

    req.user = user;
    next();
  }

  /** Returns the payload as a JwtUser only if it is a well-formed identity. */
  private toJwtUser(payload: unknown): JwtUser | null {
    if (typeof payload !== 'object' || payload === null) return null;
    const claims = payload as Record<string, unknown>;
    if (typeof claims.sub !== 'string' || claims.sub.length === 0) return null;
    if (claims.email !== undefined && typeof claims.email !== 'string') return null;
    if (
      claims.roles !== undefined &&
      !(Array.isArray(claims.roles) && claims.roles.every((r) => typeof r === 'string'))
    ) {
      return null;
    }
    return claims as JwtUser;
  }

  private unauthorized(res: Response, message: string): void {
    res.status(401).json({ statusCode: 401, error: 'Unauthorized', message });
  }
}
