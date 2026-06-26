import { Logger } from '@nestjs/common';
import { createHttpMetricsMiddleware, MetricsService } from '@food-delivery/observability';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const logger = new Logger('ApiGateway');

  // [CRITICAL] bodyParser: false — the gateway must stream request bodies
  // untouched into http-proxy-middleware. Nest's default body parser would
  // buffer the stream and break POST/PUT proxying to the microservices.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.use(createHttpMetricsMiddleware(app.get(MetricsService)));

  // Drain in-flight requests on SIGTERM/SIGINT (container stop / redeploy)
  // instead of cutting sockets abruptly.
  app.enableShutdownHooks();

  const config = app.get(ConfigService);

  // [CRITICAL] CORS lives ONLY here at the gateway — the single browser-facing
  // edge. Downstream microservices MUST keep CORS OFF (see CONTEXT.md "API Gateway"),
  // otherwise the browser sees duplicate Access-Control-Allow-Origin headers.
  const origins = (config.get<string>('CORS_ORIGINS') ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    logger.warn(
      'CORS_ORIGINS resolved to an empty list — ALL browser requests will be blocked. Set CORS_ORIGINS.',
    );
  }

  app.enableCors({
    origin: origins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  const port = config.get<number>('PORT') ?? 5000;
  await app.listen(port);

  logger.log(`API Gateway listening on http://localhost:${port}`);
  logger.log(`CORS allowed origins: ${origins.join(', ') || '(none)'}`);
}

void bootstrap();
