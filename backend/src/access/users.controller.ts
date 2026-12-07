import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Body, Controller, Get, Header, Param, Patch, Post, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from './access.decorators';
import { AuthenticatedRequest } from './access.types';
import { UsersService } from './users.service';

@ApiTags('Usuários')
@ApiBearerAuth()
@Roles(Role.ADMIN, Role.USER)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Listar contas gerenciáveis (ADMIN vê todas; USER vê apenas PARTNER)',
  })
  list(@Req() request: AuthenticatedRequest) {
    return this.users.list(request.user);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Criar conta de usuário (ADMIN cria ADMIN/USER/PARTNER; USER cria apenas PARTNER)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'username', 'password', 'role'],
      properties: {
        name: { type: 'string', example: 'Dra. Ana Parceira' },
        username: { type: 'string', example: 'ana.fisio' },
        password: { type: 'string', example: 'SenhaForte123!' },
        role: { type: 'string', enum: ['ADMIN', 'USER', 'PARTNER'], example: 'PARTNER' },
        email: { type: 'string', example: 'ana@example.test', nullable: true },
        clinicId: {
          type: 'string',
          format: 'uuid',
          description: 'Obrigatório quando ADMIN cria um PARTNER (professionalId da clínica USER).',
          nullable: true,
        },
      },
    },
  })
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.users.create(request.user, body);
  }

  @Patch(':userId/status')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'ADMIN gerencia contas; USER gerencia parceiros. Desativar revoga sessões.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['active'],
      properties: {
        active: { type: 'boolean', example: false },
      },
    },
  })
  updateStatus(
    @Req() request: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.users.updateStatus(request.user, userId, body);
  }

  @Patch(':userId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'ADMIN edita contas; USER edita apenas contas de parceiros',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string', example: 'Dra. Ana Parceira Atualizada' },
        username: { type: 'string', example: 'ana.fisio' },
        email: { type: 'string', example: 'ana@example.test', nullable: true },
        password: { type: 'string', example: 'NovaSenhaForte123!' },
        role: { type: 'string', enum: ['ADMIN', 'USER', 'PARTNER'], example: 'PARTNER' },
      },
    },
  })
  update(
    @Req() request: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.users.update(request.user, userId, body);
  }
}
