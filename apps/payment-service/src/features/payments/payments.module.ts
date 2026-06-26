import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { MessagingModule } from '../../infrastructure/messaging/messaging.module';
import { VnpayModule } from '../../infrastructure/vnpay/vnpay.module';
import { CreateVnpayPaymentController } from './create-vnpay-payment/create-vnpay-payment.controller';
import { CreateVnpayPaymentHandler } from './create-vnpay-payment/create-vnpay-payment.handler';
import { FakeCompletePaymentController } from './fake-complete/fake-complete-payment.controller';
import { HandleVnpayIpnHandler } from './vnpay-ipn/handle-vnpay-ipn.handler';
import { VnpayIpnController } from './vnpay-ipn/vnpay-ipn.controller';
import { VnpayReturnController } from './vnpay-return/vnpay-return.controller';

@Module({
  imports: [CqrsModule, MessagingModule, VnpayModule],
  controllers: [
    CreateVnpayPaymentController,
    VnpayIpnController,
    VnpayReturnController,
    FakeCompletePaymentController,
  ],
  providers: [CreateVnpayPaymentHandler, HandleVnpayIpnHandler],
})
export class PaymentsModule {}
