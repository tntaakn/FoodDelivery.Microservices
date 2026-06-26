import { Controller, Get, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QueryBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { parseIntEnv } from '../../../common/util/parse-int-env';
import { GetOrdersQuery } from './get-orders.query';
import type { OrderSummaryView } from './get-orders.handler';

@Controller('orders')
export class GetOrdersController {
  /** Page size when the caller passes no (or an invalid) `?limit=`. */
  private readonly pageDefault: number;
  /** Hard cap so a caller cannot ask for an unbounded read (the original defect). */
  private readonly pageMax: number;

  constructor(
    private readonly queryBus: QueryBus,
    config: ConfigService,
  ) {
    this.pageDefault = parseIntEnv(config.get<string>('ORDERS_PAGE_DEFAULT'), 20);
    this.pageMax = parseIntEnv(config.get<string>('ORDERS_PAGE_MAX'), 100);
  }

  /**
   * Returns the caller's most-recent orders as a bare array (response shape
   * unchanged for the customer app). Defaults to ORDERS_PAGE_DEFAULT rows and is
   * capped at ORDERS_PAGE_MAX. `?cursor=<lastOrderId>` keyset-pages older orders.
   */
  @Get()
  async getOrders(
    @CurrentUserId() customerId: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
  ): Promise<OrderSummaryView[]> {
    const limit = Math.min(parseIntEnv(limitRaw, this.pageDefault), this.pageMax);
    return this.queryBus.execute(
      new GetOrdersQuery(customerId, limit, cursor ? cursor : undefined),
    );
  }
}
