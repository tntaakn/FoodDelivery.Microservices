import {
  Body,
  Controller,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import { CreateVnpayPaymentCommand } from './create-vnpay-payment.command';
import { CreateVnpayPaymentDto } from './create-vnpay-payment.dto';
import type { CreateVnpayPaymentResult } from './create-vnpay-payment.handler';

@Controller('payments')
export class CreateVnpayPaymentController {
  private readonly internalApiKey: string;

  constructor(
    private readonly commandBus: CommandBus,
    config: ConfigService,
  ) {
    this.internalApiKey = config.getOrThrow<string>('PAYMENT_INTERNAL_API_KEY');
  }

  @Post('vnpay')
  async create(
    @Headers('x-internal-api-key') apiKey: string | undefined,
    @Body() dto: CreateVnpayPaymentDto,
  ): Promise<CreateVnpayPaymentResult> {
    if (apiKey !== this.internalApiKey) {
      throw new UnauthorizedException('Invalid internal API key.');
    }

    return this.commandBus.execute(
      new CreateVnpayPaymentCommand(dto.orderId, dto.amountMinor, dto.customerIp),
    );
  }
}
