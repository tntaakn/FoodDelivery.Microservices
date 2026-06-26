import { Logger, ValidationPipe } from '@nestjs/common';
import { createHttpMetricsMiddleware, MetricsService } from '@food-delivery/observability';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './common/filters/domain-exception.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';

async function bootstrap(): Promise<void> {
  const logger = new Logger('RestaurantService');

  const app = await NestFactory.create(AppModule);

  // Drain in-flight requests + run Prisma onModuleDestroy on SIGTERM/SIGINT.
  app.enableShutdownHooks();

  // All business routes live under /api/v1 (the gateway forwards the full
  // original URL). `/health` is excluded so probes hit it directly.
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'metrics'] });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip unknown properties
      forbidNonWhitelisted: true, // 400 on unknown properties
      transform: true, // instantiate DTO classes
    }),
  );

  // Domain invariant violations -> 400; Prisma constraint errors -> 4xx.
  app.useGlobalFilters(new DomainExceptionFilter(), new PrismaExceptionFilter());
  app.use(createHttpMetricsMiddleware(app.get(MetricsService)));

  // [CRITICAL] NO CORS here. The API gateway is the single browser-facing edge
  // and owns CORS; enabling it downstream causes duplicate
  // Access-Control-Allow-Origin headers (the "dual-CORS" trap, see CONTEXT.md).

  const config = app.get(ConfigService);
  const port = config.get<number>('PORT') ?? 5001;
  await app.listen(port);

  logger.log(`restaurant-service listening on http://localhost:${port}`);
}

void bootstrap();
