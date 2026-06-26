import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ObservabilityModule } from '@food-delivery/observability';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthMiddleware } from './common/middleware/jwt-auth.middleware';
import { buildProxy } from './common/proxy/proxy.factory';
import { HealthController } from './health/health.controller';

/**
 * Route prefixes the gateway owns, each as `[bare, subpath-wildcard]`.
 * Two entries (rather than a trailing `*` on the bare name) so the match stops
 * at a path boundary: `api/v1/restaurants` + `api/v1/restaurants/*` matches
 * `/api/v1/restaurants` and `/api/v1/restaurants/123` but NOT
 * `/api/v1/restaurants-secret`. The `*` is Express-4 / path-to-regexp-0.1.x
 * wildcard syntax (NestJS 10); NestJS 11 / Express 5 would use `*splat`.
 */
const ROUTES = {
  restaurants: ['api/v1/restaurants', 'api/v1/restaurants/*'],
  cart: ['api/v1/cart', 'api/v1/cart/*'],
  orders: ['api/v1/orders', 'api/v1/orders/*'],
  payments: ['api/v1/payments', 'api/v1/payments/*'],
  chats: ['api/v1/chats', 'api/v1/chats/*'],
  users: ['api/v1/users', 'api/v1/users/*'],
} as const;

/** Methods that mutate state — protected on the otherwise-public restaurant routes. */
const WRITE_METHODS = [
  RequestMethod.POST,
  RequestMethod.PUT,
  RequestMethod.PATCH,
  RequestMethod.DELETE,
];

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObservabilityModule.forRoot({ serviceName: 'api-gateway' }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN', '1d') },
        // Pin the verification algorithm so alg/'none' and RS256->HS256
        // confusion attacks can't slip past (don't rely on library defaults).
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [HealthController],
})
export class AppModule implements NestModule {
  constructor(private readonly config: ConfigService) {}

  configure(consumer: MiddlewareConsumer): void {
    const timeoutMs = Number(this.config.get<string>('PROXY_TIMEOUT_MS', '30000'));
    const restaurantUrl = this.config.getOrThrow<string>('RESTAURANT_SERVICE_URL');
    const cartUrl = this.config.getOrThrow<string>('CART_SERVICE_URL');
    const orderUrl = this.config.getOrThrow<string>('ORDER_SERVICE_URL');
    const paymentUrl = this.config.getOrThrow<string>('PAYMENT_SERVICE_URL');
    const chatUrl = this.config.getOrThrow<string>('CHAT_SERVICE_URL');
    const userProfileUrl = this.config.getOrThrow<string>('USER_PROFILE_SERVICE_URL');

    // ── 1) AuthN FIRST (registration order = execution order) ────────────────
    // Public:    GET /api/v1/restaurants/**  (browse restaurants & menus)
    // Protected: everything on cart + orders + chats, and any WRITE on restaurants.
    consumer.apply(JwtAuthMiddleware).forRoutes(
      ...ROUTES.cart.map((path) => ({ path, method: RequestMethod.ALL })),
      ...ROUTES.orders.map((path) => ({ path, method: RequestMethod.ALL })),
      ...ROUTES.chats.map((path) => ({ path, method: RequestMethod.ALL })),
      ...ROUTES.users.map((path) => ({ path, method: RequestMethod.ALL })),
      ...ROUTES.restaurants.flatMap((path) =>
        WRITE_METHODS.map((method) => ({ path, method })),
      ),
    );

    // ── 2) THEN proxy each prefix to its downstream service ──────────────────
    consumer
      .apply(buildProxy({ name: 'restaurant', target: restaurantUrl, timeoutMs }))
      .forRoutes(...ROUTES.restaurants);
    consumer
      .apply(buildProxy({ name: 'cart', target: cartUrl, timeoutMs }))
      .forRoutes(...ROUTES.cart);
    consumer
      .apply(buildProxy({ name: 'order', target: orderUrl, timeoutMs }))
      .forRoutes(...ROUTES.orders);
    consumer
      .apply(buildProxy({ name: 'payment', target: paymentUrl, timeoutMs }))
      .forRoutes(...ROUTES.payments);
    consumer
      .apply(buildProxy({ name: 'chat', target: chatUrl, timeoutMs }))
      .forRoutes(...ROUTES.chats);
    consumer
      .apply(buildProxy({ name: 'user-profile', target: userProfileUrl, timeoutMs }))
      .forRoutes(...ROUTES.users);
  }
}
