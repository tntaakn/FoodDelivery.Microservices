import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { PaymentEventPublisher } from '../../../infrastructure/messaging/payment-event.publisher';
import { VnpayService } from '../../../infrastructure/vnpay/vnpay.service';
import { HandleVnpayIpnCommand } from './handle-vnpay-ipn.command';

export interface VnpayIpnResponse {
  RspCode: string;
  Message: string;
}

@CommandHandler(HandleVnpayIpnCommand)
export class HandleVnpayIpnHandler
  implements ICommandHandler<HandleVnpayIpnCommand, VnpayIpnResponse>
{
  constructor(
    private readonly vnpay: VnpayService,
    private readonly publisher: PaymentEventPublisher,
  ) {}

  async execute(command: HandleVnpayIpnCommand): Promise<VnpayIpnResponse> {
    const result = this.vnpay.verifyIpn(command.query);
    if (!result.ok) {
      return { RspCode: result.rspCode, Message: result.message };
    }
    if (!result.completed) {
      return { RspCode: '00', Message: 'Payment not completed' };
    }
    if (!result.event) {
      return { RspCode: '99', Message: 'Invalid input data' };
    }

    await this.publisher.publishPaymentCompleted(result.event);
    return { RspCode: '00', Message: 'Confirm Success' };
  }
}
