import { IsOptional, IsString, Length } from 'class-validator';

export class SendMessageDto {
  @IsString()
  @Length(1, 1000)
  body!: string;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  senderName?: string;
}
