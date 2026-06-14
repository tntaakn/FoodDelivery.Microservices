import { Controller, Delete, HttpCode, HttpStatus } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { ClearCartCommand } from './clear-cart.command';

@Controller('cart')
export class ClearCartController {
  constructor(private readonly commandBus: CommandBus) {}

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async clear(@CurrentUserId() userId: string): Promise<void> {
    await this.commandBus.execute(new ClearCartCommand(userId));
  }
}
