import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { PatientsService } from './patients.service';

@Roles(Role.ADMIN, Role.PARTNER)
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: Record<string, unknown>) { return this.patients.list(query); }

  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  search(@Body() body: unknown) { return this.patients.search(body); }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id') id: string) { return this.patients.get(id); }

  @Roles(Role.ADMIN)
  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Body() body: unknown) { return this.patients.create(body); }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(@Param('id') id: string, @Body() body: unknown) { return this.patients.update(id, body); }
}
