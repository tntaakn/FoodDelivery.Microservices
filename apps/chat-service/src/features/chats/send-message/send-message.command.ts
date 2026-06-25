import type { SendMessageDto } from './send-message.dto';

export class SendMessageCommand {
  constructor(
    public readonly conversationId: string,
    public readonly userId: string,
    public readonly roles: string[],
    public readonly dto: SendMessageDto,
  ) {}
}
