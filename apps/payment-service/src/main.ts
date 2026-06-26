import { Logger, ValidationPipe } from '@nestjs/common';
import { createHttpMetricsMiddleware, MetricsService } from '@food-delivery/observability';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const logger = new Logger('PaymentService');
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
  app.use(createHttpMetricsMiddleware(app.get(MetricsService)));

  const config = app.get(ConfigService);
  const port = config.get<number>('PORT') ?? 5004;
  await app.listen(port);

  logger.log(`payment-service listening on http://localhost:${port}`);
}

void bootstrap();
