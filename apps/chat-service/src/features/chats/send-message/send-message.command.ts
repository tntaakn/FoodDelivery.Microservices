import type { SendMessageDto } from './send-message.dto';

export class SendMessageCommand {
  constructor(
    public readonly conversationId: string,
    public readonly userId: string,
    public readonly roles: string[],
    /** Trusted x-restaurant-id (restaurant-ownership), or null. */
    public readonly restaurantId: string | null,
    public readonly dto: SendMessageDto,
  ) {}
}
