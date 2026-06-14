import { Controller, Get } from '@nestjs/common';

/**
 * Liveness probe. Excluded from the `api/v1` global prefix (see main.ts) so it
 * sits at `/health` for container healthchecks and direct probing.
 *
 * Deliberately does NOT touch Postgres or RabbitMQ: liveness must stay green
 * while a backing service is briefly down (a DB blip surfaces as a failed event
 * retry / a 5xx on the affected route, not a dead container).
 */
@Controller('health')
export class HealthController {
  @Get()
  check(): { status: string; service: string } {
    return { status: 'ok', service: 'order-service' };
  }
}
