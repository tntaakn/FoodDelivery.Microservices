import type { DynamicModule } from '@nestjs/common';

export interface ObservabilityOptions {
  serviceName: string;
}

export declare class MetricsService {
  readonly contentType: string;
  metrics(): Promise<string>;
  observeHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    durationSeconds: number,
  ): void;
}

export declare class ObservabilityModule {
  static forRoot(options: ObservabilityOptions): DynamicModule;
}

export declare function createHttpMetricsMiddleware(
  metricsService: MetricsService,
): (request: unknown, response: { on(event: 'finish', listener: () => void): void }, next: () => void) => void;
