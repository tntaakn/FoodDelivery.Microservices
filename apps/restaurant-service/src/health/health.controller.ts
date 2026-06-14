import { Controller, Get } from '@nestjs/common';

/**
 * Liveness probe. Excluded from the `api/v1` global prefix (see main.ts) so it
 * sits at `/health` for container healthchecks and direct probing — it is NOT
 * proxied through the gateway (the gateway has its own `/health`).
 */
@Controller('health')
export class HealthController {
  @Get()
  check(): { status: string; service: string } {
    return { status: 'ok', service: 'restaurant-service' };
  }
}
