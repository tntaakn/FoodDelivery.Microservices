import { Controller, Get } from '@nestjs/common';

/**
 * Liveness probe for the gateway process itself (not the downstream services).
 * Lives outside the `/api/v1/*` proxy namespace so it is served locally.
 */
@Controller('health')
export class HealthController {
  @Get()
  check(): { status: string; service: string } {
    return { status: 'ok', service: 'api-gateway' };
  }
}
