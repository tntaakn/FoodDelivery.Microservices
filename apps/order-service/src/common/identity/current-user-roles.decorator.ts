import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';

/** The trusted roles header the API gateway injects from a verified JWT. */
export const USER_ROLES_HEADER = 'x-user-roles';

/** Resolves JWT roles forwarded by the gateway as a comma-separated header. */
export const CurrentUserRoles = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string[] => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const raw = request.headers[USER_ROLES_HEADER];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== 'string' || value.trim().length === 0) return [];
    return value
      .split(',')
      .map((role) => role.trim())
      .filter((role) => role.length > 0);
  },
);
