import { Controller, Get, Logger, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import type { Response } from 'express';
import { toMessage } from '../../../common/util/to-message';
import { VnpayService } from '../../../infrastructure/vnpay/vnpay.service';
import { HandleVnpayIpnCommand } from '../vnpay-ipn/handle-vnpay-ipn.command';

/**
 * VNPay browser RETURN endpoint. VNPay sends the user back here after payment.
 *
 * Two responsibilities:
 *  1. **Reconcile the order** by running the SAME verify-and-publish path as the
 *     server-to-server IPN (`HandleVnpayIpnCommand`). This is idempotent
 *     (order-service no-ops a payment.completed for an order that already left
 *     PENDING), so it is safe to run alongside the IPN. It is also what lets the
 *     flow complete on `localhost`, where VNPay's IPN cannot reach a private host
 *     — without it a paid order would stay PENDING and the timeout sweep would
 *     wrongly cancel it. In production the IPN remains the authoritative trigger;
 *     this return path is a belt-and-braces that simply wins the race when it can.
 *  2. **Redirect** the browser back to the order page with a `paymentStatus` the
 *     UI can surface (success / failed / invalid).
 */
@Controller('payments/vnpay')
export class VnpayReturnController {
  private readonly logger = new Logger(VnpayReturnController.name);
  private readonly customerAppUrl: string;

  constructor(
    private readonly vnpay: VnpayService,
    private readonly commandBus: CommandBus,
    config: ConfigService,
  ) {
    this.customerAppUrl = config
      .get<string>('CUSTOMER_APP_URL', 'http://localhost:3001')
      .replace(/\/+$/, '');
  }

  @Get('return')
  async handleReturn(
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ): Promise<void> {
    const orderId = stringValue(query.vnp_TxnRef);
    const validSignature = this.vnpay.verifySignature(query);
    const successful =
      validSignature &&
      stringValue(query.vnp_ResponseCode) === '00' &&
      stringValue(query.vnp_TransactionStatus) === '00';

    // Reconcile a successful payment now (idempotent). A failure here must not
    // break the redirect: the IPN (prod) or the next attempt still completes it.
    if (successful) {
      try {
        await this.commandBus.execute(new HandleVnpayIpnCommand(query));
      } catch (error) {
        this.logger.warn(
          `Reconcile-on-return thất bại cho đơn ${orderId}: ${toMessage(error)}`,
        );
      }
    }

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
