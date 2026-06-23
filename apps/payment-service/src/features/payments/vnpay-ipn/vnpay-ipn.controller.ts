import { Controller, Get, Logger, Query } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { toMessage } from '../../../common/util/to-message';
import { HandleVnpayIpnCommand } from './handle-vnpay-ipn.command';
import type { VnpayIpnResponse } from './handle-vnpay-ipn.handler';

@Controller('payments/vnpay')
export class VnpayIpnController {
  private readonly logger = new Logger(VnpayIpnController.name);

  constructor(private readonly commandBus: CommandBus) {}

  @Get('ipn')
  async handleIpn(@Query() query: Record<string, unknown>): Promise<VnpayIpnResponse> {
    try {
      return await this.commandBus.execute(new HandleVnpayIpnCommand(query));
    } catch (error) {
      this.logger.error(`Lỗi xử lý IPN VNPay: ${toMessage(error)}`);
      return { RspCode: '99', Message: 'Unknown error' };
    }
  }
}
