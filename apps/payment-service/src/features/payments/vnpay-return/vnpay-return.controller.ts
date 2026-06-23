import { Controller, Get, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { VnpayService } from '../../../infrastructure/vnpay/vnpay.service';

@Controller('payments/vnpay')
export class VnpayReturnController {
  private readonly customerAppUrl: string;

  constructor(
    private readonly vnpay: VnpayService,
    config: ConfigService,
  ) {
    this.customerAppUrl = config
      .get<string>('CUSTOMER_APP_URL', 'http://localhost:3001')
      .replace(/\/+$/, '');
  }

  @Get('return')
  handleReturn(
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ): void {
    const orderId = stringValue(query.vnp_TxnRef);
    const validSignature = this.vnpay.verifySignature(query);
    const successful =
      validSignature &&
      stringValue(query.vnp_ResponseCode) === '00' &&
      stringValue(query.vnp_TransactionStatus) === '00';
    const status = !validSignature ? 'invalid' : successful ? 'success' : 'failed';
    const target = new URL(
      orderId
        ? `${this.customerAppUrl}/customer/orders/${encodeURIComponent(orderId)}`
        : `${this.customerAppUrl}/customer/orders`,
    );
    target.searchParams.set('paymentProvider', 'VNPAY');
    target.searchParams.set('paymentStatus', status);
    res.redirect(302, target.toString());
  }
}

function stringValue(value: unknown): string | undefined {
  if (Array.isArray(value)) return stringValue(value[0]);
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
