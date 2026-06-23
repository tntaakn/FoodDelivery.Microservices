import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateVnpayPaymentDto {
  @IsString()
  @MaxLength(100)
  orderId!: string;

  @IsInt()
  @Min(1)
  amountMinor!: number;

  @IsOptional()
  @IsString()
  @MaxLength(45)
  customerIp?: string;
}
