import { randomUUID } from 'node:crypto';
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { CreateRestaurantCommand } from './create-restaurant.command';
import { CreateRestaurantDto } from './create-restaurant.dto';

@Controller('restaurants')
export class CreateRestaurantController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateRestaurantDto): Promise<{ id: string }> {
    // The id is allocated here (application layer), not by the DB, so the
    // response can return it immediately and the domain entity is fully formed.
    const id = randomUUID();
    await this.commandBus.execute(
      new CreateRestaurantCommand(id, dto.name, dto.address ?? null, dto.phone ?? null),
    );
    return { id };
  }
}
