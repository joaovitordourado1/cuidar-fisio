import { ApiTags, ApiBearerAuth, ApiQuery, ApiBody, ApiOkResponse } from '@nestjs/swagger';
import { patient } from '../documentation/examples';
import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { PatientsService } from './patients.service';

@Roles(Role.USER, Role.PARTNER)
@ApiTags('Pacientes')
@ApiBearerAuth()
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOkResponse({ description: 'Lista paginada com responsável quando informado.', schema: {
    type: 'object', required: ['items', 'page', 'limit', 'hasMore'], properties: {
      items: { type: 'array', items: { type: 'object', required: ['id', 'name', 'guardian'], properties: {
        id: { type: 'string', format: 'uuid' }, name: { type: 'string' }, guardian: { type: 'string', nullable: true },
      } } }, page: { type: 'integer' }, limit: { type: 'integer' }, hasMore: { type: 'boolean' },
    },
  } })
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.patients.list(request.user, query);
  }

  @ApiBody({ schema: { type: 'object', example: { q: 'Exemplo', page: 1, limit: 20 } } })
  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  find(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.patients.find(request.user, body);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.patients.get(request.user, id);
  }

  @Roles(Role.USER)
  @ApiBody({ description: 'Informe guardian para menores de 18 anos.', schema: { type: 'object', example: patient } })
  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.patients.create(request.user, body);
  }

  @ApiBody({ schema: { type: 'object', example: { phone: '(85) 99999-9998' } } })
  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  update(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.patients.update(request.user, id, body);
  }
}
