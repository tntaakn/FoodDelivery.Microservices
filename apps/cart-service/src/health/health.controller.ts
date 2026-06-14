import { Controller, Get } from '@nestjs/common';

/**
 * Liveness probe. Excluded from the `api/v1` global prefix (see main.ts) so it
 * sits at `/health` for container healthchecks and direct probing.
 *
 * Deliberately does NOT touch Redis or RabbitMQ: liveness must stay green while
 * a backing service is briefly down (the anti-crash wrappers turn those outages
 * into 503s on the affected business routes, not a dead container).
 */
@Controller('health')
export class HealthController {
  @Get()
  check(): { status: string; service: string } {
    return { status: 'ok', service: 'cart-service' };
  }
}
