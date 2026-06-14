import {
  type ExecutionContext,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import type { Request } from 'express';

/** The trusted identity header the API gateway injects from a verified JWT. */
export const USER_ID_HEADER = 'x-user-id';

/**
 * Resolves the authenticated customer's id from the `x-user-id` request header.
 *
 * TRUST BOUNDARY: this is the ONLY accepted source of identity. The gateway
 * verifies the JWT and injects `x-user-id` (stripping any client-supplied copy),
 * so order-service trusts the header and NEVER a `customerId` from the body or
 * query. A missing/blank header means the request never passed the gateway → 401.
 */
export const CurrentUserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const raw = request.headers[USER_ID_HEADER];
    const userId = Array.isArray(raw) ? raw[0] : raw;

    if (typeof userId !== 'string' || userId.trim().length === 0) {
      throw new UnauthorizedException(
        'Thiếu danh tính người dùng (x-user-id). Yêu cầu phải đi qua API gateway.',
      );
    }
    return userId.trim();
  },
);
