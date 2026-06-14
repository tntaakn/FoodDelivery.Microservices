import { Module } from '@nestjs/common';
import { OrderRepository } from '../../domain/order/order.repository';
import { PrismaOrderRepository } from './repositories/prisma-order.repository';

/**
 * Binds the domain repository PORT (abstract class) to its Prisma adapter.
 * Command handlers depend on the abstract `OrderRepository`; this module decides
 * the concrete implementation — so the domain/application layers never see Prisma.
 */
@Module({
  providers: [{ provide: OrderRepository, useClass: PrismaOrderRepository }],
  exports: [OrderRepository],
})
export class PersistenceModule {}
