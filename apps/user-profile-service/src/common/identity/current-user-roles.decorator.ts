import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';

export const USER_ROLES_HEADER = 'x-user-roles';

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
