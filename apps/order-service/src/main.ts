import { Logger, ValidationPipe } from '@nestjs/common';
import { createHttpMetricsMiddleware, MetricsService } from '@food-delivery/observability';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { type MicroserviceOptions, Transport } from '@nestjs/microservices';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './common/filters/domain-exception.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { parseIntEnv } from './common/util/parse-int-env';

/**
 * order-service is a HYBRID app:
 *  - an HTTP server (gateway proxies `api/v1/orders/**` here; `/health` for probes)
 *  - a RabbitMQ microservice that CONSUMES CartCheckoutEvent (Giai đoạn 5).
 *
 * The RMQ consumer is attached with `noAck: false` (MANUAL ack): a checkout
 * message is only removed from the queue once its order is durably persisted, so
 * a crash mid-handle redelivers the message instead of losing the order.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('OrderService');

  const app = await NestFactory.create(AppModule);

  // Drain in-flight requests + run Prisma onModuleDestroy + close the broker
  // connection on SIGTERM/SIGINT.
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

  // Domain invariant violations -> 400/409; Prisma constraint errors -> 4xx.
  // (HTTP-only: the RMQ consumer does its own error handling — see its controller.)
  app.useGlobalFilters(new DomainExceptionFilter(), new PrismaExceptionFilter());
  app.use(createHttpMetricsMiddleware(app.get(MetricsService)));

  // [CRITICAL] NO CORS here. The API gateway is the single browser-facing edge
  // and owns CORS; enabling it downstream causes duplicate
  // Access-Control-Allow-Origin headers (the "dual-CORS" trap, see CONTEXT.md).

  const config = app.get(ConfigService);

  // Attach the RMQ consumer. The queue + options MUST match cart-service's
  // publisher (queue name + `durable`) or the broker rejects the redeclaration.
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [config.getOrThrow<string>('RABBITMQ_URL')],
      queue: config.get<string>(
        'RABBITMQ_CART_CHECKOUT_QUEUE',
        QUEUE_NAMES.CART_CHECKOUT,
      ),
      queueOptions: { durable: true },
      noAck: false, // MANUAL ack — the heart of the at-least-once guarantee
      prefetchCount: parseIntEnv(config.get<string>('RABBITMQ_PREFETCH'), 1),
    },
  });

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [config.getOrThrow<string>('RABBITMQ_URL')],
      queue: config.get<string>(
        'RABBITMQ_PAYMENT_COMPLETED_QUEUE',
        QUEUE_NAMES.PAYMENT_COMPLETED,
      ),
      queueOptions: { durable: true },
      noAck: false,
      prefetchCount: parseIntEnv(config.get<string>('RABBITMQ_PREFETCH'), 1),
    },
  });

  const port = config.get<number>('PORT') ?? 5003;

  // Bring up HTTP FIRST: app.listen() runs onModuleInit (Prisma connects) and
  // opens the port. Only THEN start consuming, so a checkout message can never
  // arrive before the DB connection is ready.
  await app.listen(port);
  await app.startAllMicroservices();

  logger.log(`order-service listening on http://localhost:${port}`);
  logger.log('order-service consuming CartCheckoutEvent and PaymentCompletedEvent from RabbitMQ.');
}

void bootstrap();
