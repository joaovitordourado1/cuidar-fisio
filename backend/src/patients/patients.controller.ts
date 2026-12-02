import { ApiTags, ApiBearerAuth, ApiQuery, ApiBody } from '@nestjs/swagger';
import { patient } from '../documentation/examples';
import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { PatientsService } from './patients.service';

@Roles(Role.ADMIN, Role.USER, Role.PARTNER)
@ApiTags('Pacientes')
@ApiBearerAuth()
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: Record<string, unknown>) { return this.patients.list(query); }

  @ApiBody({ schema: { type: 'object', example: { q: 'Exemplo', page: 1, limit: 20 } } })
  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  find(@Body() body: unknown) { return this.patients.find(body); }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id') id: string) { return this.patients.get(id); }

  @Roles(Role.ADMIN, Role.USER)
  @ApiBody({ description: 'Informe guardian para menores de 18 anos.', schema: { type: 'object', example: patient } })
  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Body() body: unknown) { return this.patients.create(body); }

  @ApiBody({ schema: { type: 'object', example: { phone: '(85) 99999-9998' } } })
  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(@Param('id') id: string, @Body() body: unknown) { return this.patients.update(id, body); }
}
