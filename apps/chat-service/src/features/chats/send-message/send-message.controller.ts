import { Body, Controller, Param, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CurrentUserId } from '../../../common/identity/current-user-id.decorator';
import { CurrentUserRoles } from '../../../common/identity/current-user-roles.decorator';
import type { ChatMessageView } from '../chat.view';
import { SendMessageCommand } from './send-message.command';
import { SendMessageDto } from './send-message.dto';

@Controller('chats')
export class SendMessageController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post('conversations/:conversationId/messages')
  async send(
    @Param('conversationId') conversationId: string,
    @CurrentUserId() userId: string,
    @CurrentUserRoles() roles: string[],
    @Body() dto: SendMessageDto,
  ): Promise<ChatMessageView> {
    return this.commandBus.execute(
      new SendMessageCommand(conversationId, userId, roles, dto),
    );
  }
}
