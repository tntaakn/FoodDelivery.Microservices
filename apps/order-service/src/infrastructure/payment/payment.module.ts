import { Module } from '@nestjs/common';
import { PaymentClient } from '../../domain/payment/payment.client';
import { HttpPaymentClient } from './http-payment.client';

@Module({
  providers: [{ provide: PaymentClient, useClass: HttpPaymentClient }],
  exports: [PaymentClient],
})
export class PaymentModule {}
