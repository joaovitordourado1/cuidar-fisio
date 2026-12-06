import { ApiTags, ApiBody, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public, Roles } from './access.decorators';
import { AccessService } from './access.service';
import { AuthenticatedRequest } from './access.types';

@ApiTags('Acesso')
@Controller('auth')
export class AccessController {
  constructor(private readonly access: AccessService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @ApiOperation({ summary: 'Autenticar com nome de usuário e senha para obter um token JWT' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['username', 'password'],
      properties: {
        username: { type: 'string', example: 'admin' },
        password: { type: 'string', example: 'CuidarDemo123!' },
      },
      example: { username: 'admin', password: 'CuidarDemo123!' },
    },
  })
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) {
    return this.access.login(body);
  }

  @Roles(Role.ADMIN, Role.USER, Role.PARTNER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retornar o perfil da profissional autenticada pelo token JWT' })
  @Get('me')
  roleCurrent(@Req() request: AuthenticatedRequest) {
    const { professionalId, name, username, role } = request.user;
    return { id: professionalId, name, username, role };
  }

  @Roles(Role.ADMIN, Role.USER, Role.PARTNER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revogar a sessão do token JWT atual' })
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: AuthenticatedRequest) {
    await this.access.logout(request.user.sessionId);
  }
}
