const {
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  Res,
} = require('@nestjs/common');
const {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} = require('prom-client');

const OBSERVABILITY_OPTIONS = Symbol('OBSERVABILITY_OPTIONS');

class MetricsService {
  constructor(options) {
    this.registry = new Registry();
    this.registry.setDefaultLabels({ service: options.serviceName });

    collectDefaultMetrics({ register: this.registry });

    this.httpRequestsTotal = new Counter({
      name: 'http_requests_total',
      help: 'Total HTTP requests handled by the service.',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    this.httpRequestDurationSeconds = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration in seconds.',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [this.registry],
    });
  }

  get contentType() {
    return this.registry.contentType;
  }

  metrics() {
    return this.registry.metrics();
  }

  observeHttpRequest(method, route, statusCode, durationSeconds) {
    const labels = {
      method: method.toUpperCase(),
      route,
      status_code: String(statusCode),
    };

    this.httpRequestsTotal.inc(labels);
    this.httpRequestDurationSeconds.observe(labels, durationSeconds);
  }
}

Injectable()(MetricsService);
Inject(OBSERVABILITY_OPTIONS)(MetricsService, undefined, 0);

class MetricsController {
  constructor(metricsService) {
    this.metricsService = metricsService;
  }

  scrape(response) {
    response.setHeader('Content-Type', this.metricsService.contentType);
    return this.metricsService.metrics();
  }
}

Controller('metrics')(MetricsController);
Inject(MetricsService)(MetricsController, undefined, 0);
Get()(MetricsController.prototype, 'scrape', Object.getOwnPropertyDescriptor(MetricsController.prototype, 'scrape'));
Res({ passthrough: true })(MetricsController.prototype, 'scrape', 0);

class ObservabilityModule {
  static forRoot(options) {
    return {
      module: ObservabilityModule,
      controllers: [MetricsController],
      providers: [
        {
          provide: OBSERVABILITY_OPTIONS,
          useValue: options,
        },
        MetricsService,
      ],
      exports: [MetricsService],
    };
  }
}

Module({})(ObservabilityModule);

function createHttpMetricsMiddleware(metricsService) {
  return (request, response, next) => {
    if (pathWithoutQuery(request) === '/metrics') {
      next();
      return;
    }

    const startedAt = process.hrtime.bigint();

    response.on('finish', () => {
      const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
      metricsService.observeHttpRequest(
        request.method || 'UNKNOWN',
        routeFor(request),
        response.statusCode || 0,
        durationSeconds,
      );
    });

    next();
  };
}

function routeFor(request) {
  const routePath = stringifyRoutePath(request.route && request.route.path);
  const baseUrl = request.baseUrl || '';

  if (routePath !== null) {
    return normalizeRoute(`${baseUrl}${routePath}`);
  }

  return normalizeRoute(request.originalUrl || request.url || request.path || '/unknown');
}

function stringifyRoutePath(path) {
  if (typeof path === 'string') {
    return path;
  }

  if (path instanceof RegExp) {
    return '<regex>';
  }

  if (Array.isArray(path)) {
    return path.map((item) => stringifyRoutePath(item) || '<unknown>').join('|');
  }

  return null;
}

function pathWithoutQuery(request) {
  return (request.originalUrl || request.url || request.path || '').split('?')[0] || '/';
}

function normalizeRoute(value) {
  const path = value.split('?')[0] || '/';
  const withLeadingSlash = path.startsWith('/') ? path : `/${path}`;

  return withLeadingSlash
    .split('/')
    .map((segment) => {
      if (segment.length === 0) {
        return segment;
      }

      if (/^\d+$/.test(segment)) {
        return ':id';
      }

      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(segment)) {
        return ':uuid';
      }

      if (/^lt-cust-\d+$/i.test(segment)) {
        return ':customerId';
      }

      if (/^[A-Za-z0-9_-]{24,}$/.test(segment)) {
        return ':id';
      }

      return segment;
    })
    .join('/');
}

module.exports = {
  MetricsService,
  ObservabilityModule,
  createHttpMetricsMiddleware,
};
