import {
  type ExecutionContext,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import type { Request } from 'express';

export const USER_ID_HEADER = 'x-user-id';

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
