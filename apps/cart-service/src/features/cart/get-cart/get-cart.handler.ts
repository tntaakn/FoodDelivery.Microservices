import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { CartRepository } from '../../../domain/cart/cart.repository';
import { type CartView, toCartView } from '../cart-view';
import { GetCartQuery } from './get-cart.query';

/**
 * Read side. Unlike restaurant-service's reads (which bypass the domain because
 * there's a separate SQL read model), the cart's ONLY representation is the
 * Redis blob — so we reuse the aggregate to keep the total invariant in one
 * place. An absent cart loads as empty, so this never 404s.
 */
@QueryHandler(GetCartQuery)
export class GetCartHandler implements IQueryHandler<GetCartQuery, CartView> {
  constructor(private readonly carts: CartRepository) {}

  async execute(query: GetCartQuery): Promise<CartView> {
    const cart = await this.carts.load(query.userId);
    return toCartView(cart);
  }
}
