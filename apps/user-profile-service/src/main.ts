import { Logger, ValidationPipe } from '@nestjs/common';
import { createHttpMetricsMiddleware, MetricsService } from '@food-delivery/observability';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { type MicroserviceOptions, Transport } from '@nestjs/microservices';
import { QUEUE_NAMES } from '@food-delivery/shared-messaging';
import { AppModule } from './app.module';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { parseIntEnv } from './common/util/parse-int-env';

async function bootstrap(): Promise<void> {
  const logger = new Logger('UserProfileService');
  const app = await NestFactory.create(AppModule);

  app.enableShutdownHooks();
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'metrics'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new PrismaExceptionFilter());
  app.use(createHttpMetricsMiddleware(app.get(MetricsService)));

  const config = app.get(ConfigService);
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [config.getOrThrow<string>('RABBITMQ_URL')],
      queue: config.get<string>(
        'RABBITMQ_USER_PROFILE_QUEUE',
        QUEUE_NAMES.USER_PROFILE,
      ),
      queueOptions: { durable: true },
      noAck: false,
      prefetchCount: parseIntEnv(config.get<string>('RABBITMQ_PREFETCH'), 1),
    },
  });

  const port = config.get<number>('PORT') ?? 5006;
  await app.listen(port);
  await app.startAllMicroservices();

  logger.log(`user-profile-service listening on http://localhost:${port}`);
  logger.log('user-profile-service consuming order profile events from RabbitMQ.');
}

void bootstrap();
