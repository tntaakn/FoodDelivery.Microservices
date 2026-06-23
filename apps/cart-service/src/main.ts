import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './common/filters/domain-exception.filter';

async function bootstrap(): Promise<void> {
  const logger = new Logger('CartService');

  const app = await NestFactory.create(AppModule);

  // Drain in-flight requests + run onModuleDestroy (Redis quit, broker close) on
  // SIGTERM/SIGINT.
  app.enableShutdownHooks();

  // All business routes live under /api/v1 (the gateway forwards the full
  // original URL). `/health` is excluded so probes hit it directly.
  app.setGlobalPrefix('api/v1', { exclude: ['health'] });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip unknown properties
      forbidNonWhitelisted: true, // 400 on unknown properties
      transform: true, // instantiate DTO classes
    }),
  );

  // Domain invariant violations (e.g. "items from two restaurants") -> 400.
  app.useGlobalFilters(new DomainExceptionFilter());

  // [CRITICAL] NO CORS here. The API gateway is the single browser-facing edge
  // and owns CORS; enabling it downstream causes duplicate
  // Access-Control-Allow-Origin headers (the "dual-CORS" trap, see CONTEXT.md).

  const config = app.get(ConfigService);
  const port = config.get<number>('PORT') ?? 5002;
  await app.listen(port);

  logger.log(`cart-service listening on http://localhost:${port}`);
}

void bootstrap();
