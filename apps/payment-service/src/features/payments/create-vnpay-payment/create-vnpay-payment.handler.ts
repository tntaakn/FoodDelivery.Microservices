import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { VnpayService } from '../../../infrastructure/vnpay/vnpay.service';
import { CreateVnpayPaymentCommand } from './create-vnpay-payment.command';

export interface CreateVnpayPaymentResult {
  paymentUrl: string;
}

@CommandHandler(CreateVnpayPaymentCommand)
export class CreateVnpayPaymentHandler
  implements ICommandHandler<CreateVnpayPaymentCommand, CreateVnpayPaymentResult>
{
  constructor(private readonly vnpay: VnpayService) {}

  async execute(command: CreateVnpayPaymentCommand): Promise<CreateVnpayPaymentResult> {
    return {
      paymentUrl: this.vnpay.createPaymentUrl({
        orderId: command.orderId,
        amountMinor: command.amountMinor,
        customerIp: command.customerIp,
      }),
    };
  }
}
