import { Logger, ValidationPipe } from '@nestjs/common';
import { createHttpMetricsMiddleware, MetricsService } from '@food-delivery/observability';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { type MicroserviceOptions, Transport } from '@nestjs/microservices';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './common/filters/domain-exception.filter';
import { parseIntEnv } from './common/util/parse-int-env';

/**
 * cart-service is now a HYBRID app:
 *  - an HTTP server (cart + checkout, proxied under `api/v1/cart/**`), and
 *  - a RabbitMQ consumer of MenuItemUpdatedEvent (restaurant-service → cart) so a
 *    price/availability change revalidates carts holding that item.
 *
 * The consumer uses `noAck: false` (manual ack); failures go to a delayed-retry
 * queue and ultimately a DLQ via RabbitGateway (see ApplyMenuItemUpdateController).
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('CartService');

  const app = await NestFactory.create(AppModule);

  // Drain in-flight requests + run onModuleDestroy (Redis quit, broker close) on
  // SIGTERM/SIGINT.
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

  // Domain invariant violations (e.g. "items from two restaurants") -> 400.
  app.useGlobalFilters(new DomainExceptionFilter());
  app.use(createHttpMetricsMiddleware(app.get(MetricsService)));

  // [CRITICAL] NO CORS here. The API gateway is the single browser-facing edge
  // and owns CORS; enabling it downstream causes duplicate
  // Access-Control-Allow-Origin headers (the "dual-CORS" trap, see CONTEXT.md).

  const config = app.get(ConfigService);

  // Consume MenuItemUpdatedEvent. The queue + options must match restaurant-service's
  // relay publish target (queue name + durable) or the broker rejects redeclaration.
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [config.getOrThrow<string>('RABBITMQ_URL')],
      queue: config.get<string>(
        'RABBITMQ_MENU_ITEM_UPDATED_QUEUE',
        QUEUE_NAMES.MENU_ITEM_UPDATED,
      ),
      queueOptions: { durable: true },
      noAck: false,
      prefetchCount: parseIntEnv(config.get<string>('RABBITMQ_PREFETCH'), 1),
    },
  });

  const port = config.get<number>('PORT') ?? 5002;

  // Bring up HTTP first (Redis connects on init), then start consuming.
  await app.listen(port);
  await app.startAllMicroservices();

  logger.log(`cart-service listening on http://localhost:${port}`);
  logger.log('cart-service consuming MenuItemUpdatedEvent from RabbitMQ.');
}

void bootstrap();
