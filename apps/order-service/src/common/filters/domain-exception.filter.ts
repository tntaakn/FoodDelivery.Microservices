import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  DomainError,
  IllegalStateTransitionError,
} from '../../domain/shared/domain.error';

/**
 * Translates domain-layer errors into HTTP responses at the edge, so the domain
 * stays framework-agnostic (it never imports NestJS to throw an HttpException).
 *
 * - An illegal status transition is a conflict with the current state ⇒ 409.
 * - Any other broken invariant is a bad request ⇒ 400.
 *
 * NB: this filter is HTTP-only. Domain errors raised while consuming a RabbitMQ
 * message never reach it — the event handler catches them itself and treats them
 * as poison messages (see process-checkout.controller.ts).
 */
@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: DomainError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof IllegalStateTransitionError
        ? HttpStatus.CONFLICT
        : HttpStatus.BAD_REQUEST;

    response.status(status).json({
      statusCode: status,
      error: status === HttpStatus.CONFLICT ? 'Conflict' : 'Bad Request',
      message: exception.message,
    });
  }
}
