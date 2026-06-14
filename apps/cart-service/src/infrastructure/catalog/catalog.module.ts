import { Module } from '@nestjs/common';
import { RestaurantCatalogPort } from '../../domain/catalog/restaurant-catalog.port';
import { HttpRestaurantCatalogClient } from './http-restaurant-catalog.client';

/**
 * Binds the outbound RestaurantCatalog PORT to its HTTP adapter, so the
 * application layer depends only on the port — never on `fetch` or the
 * restaurant-service URL.
 */
@Module({
  providers: [
    { provide: RestaurantCatalogPort, useClass: HttpRestaurantCatalogClient },
  ],
  exports: [RestaurantCatalogPort],
})
export class CatalogModule {}
