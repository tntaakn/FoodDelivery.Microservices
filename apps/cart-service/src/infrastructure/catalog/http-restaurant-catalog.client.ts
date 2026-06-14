import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';
import {
  type CatalogMenuItem,
  RestaurantCatalogPort,
} from '../../domain/catalog/restaurant-catalog.port';

/** Mirrors restaurant-service's GET /api/v1/restaurants/:id/menus read model. */
interface MenuView {
  id: string;
  name: string;
  items: MenuItemView[];
}
interface MenuItemView {
  id: string;
  name: string;
  description: string | null;
  priceMinor: number;
  isAvailable: boolean;
}

/**
 * Resolves authoritative item facts by calling restaurant-service directly
 * (east-west, service-to-service — NOT through the gateway). The restaurant read
 * endpoints are public, so no JWT is forwarded. A single GET returns the
 * restaurant's menus-with-items, which we scan for the requested item.
 */
@Injectable()
export class HttpRestaurantCatalogClient extends RestaurantCatalogPort {
  private readonly logger = new Logger(HttpRestaurantCatalogClient.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    super();
    this.baseUrl = config
      .getOrThrow<string>('RESTAURANT_SERVICE_URL')
      .replace(/\/+$/, '');
    this.timeoutMs = parseIntEnv(config.get<string>('RESTAURANT_HTTP_TIMEOUT_MS'), 5000);
  }

  async findMenuItem(
    restaurantId: string,
    menuItemId: string,
  ): Promise<CatalogMenuItem | null> {
    const url = `${this.baseUrl}/api/v1/restaurants/${encodeURIComponent(
      restaurantId,
    )}/menus`;
    const menus = await this.fetchMenus(url, restaurantId);

    for (const menu of menus) {
      const item = menu.items.find((candidate) => candidate.id === menuItemId);
      if (item) {
        return {
          menuItemId: item.id,
          restaurantId,
          name: item.name,
          unitMinor: item.priceMinor,
          isAvailable: item.isAvailable,
        };
      }
    }
    return null;
  }

  private async fetchMenus(url: string, restaurantId: string): Promise<MenuView[]> {
    // AbortController bounds the call: a hung restaurant-service aborts → 503,
    // never a stuck request holding a worker.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { accept: 'application/json' },
      });
      if (!response.ok) {
        this.logger.error(`restaurant-service trả về ${response.status} cho ${url}`);
        throw new ServiceUnavailableException(
          'Không lấy được thông tin món ăn từ dịch vụ nhà hàng.',
        );
      }
      return (await response.json()) as MenuView[];
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      // Network down, DNS failure, or AbortError (timeout).
      this.logger.error(
        `Lỗi gọi restaurant-service (restaurant ${restaurantId}): ${toMessage(error)}`,
      );
      throw new ServiceUnavailableException(
        'Dịch vụ nhà hàng đang gián đoạn, vui lòng thử lại.',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
