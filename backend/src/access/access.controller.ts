import { ApiTags, ApiBody, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public, Roles } from './access.decorators';
import { AccessService } from './access.service';
import { AuthenticatedRequest } from './access.types';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  extractSessionCookie,
} from './session-cookie';

interface CookieResponse {
  setHeader(name: string, value: string): void;
}

@ApiTags('Acesso')
@Controller('auth')
export class AccessController {
  constructor(private readonly access: AccessService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Autenticar com nome de usuário e senha para obter um token JWT e cookie HttpOnly',
  })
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
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: CookieResponse) {
    const result = await this.access.login(body);
    response.setHeader('Set-Cookie', buildSessionCookieHeader(result.accessToken, result.expiresIn));
    return result;
  }

  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Restaurar a sessão JWT ativa a partir do cookie HttpOnly ao recarregar a página',
  })
  @Get('session')
  async restoreSession(
    @Req() request: { headers: { cookie?: string } },
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    const cookieToken = extractSessionCookie(request.headers.cookie);
    if (!cookieToken) {
      throw new UnauthorizedException({
        error: { code: 'UNAUTHENTICATED', message: 'Sessão não encontrada.', details: [] },
      });
    }

    const restored = await this.access.restoreSession(cookieToken);
    if (!restored) {
      response.setHeader('Set-Cookie', buildClearSessionCookieHeader());
      throw new UnauthorizedException({
        error: { code: 'UNAUTHENTICATED', message: 'Sessão inválida ou expirada.', details: [] },
      });
    }

    return restored;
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
  @ApiOperation({ summary: 'Revogar a sessão do token JWT atual e limpar o cookie HttpOnly' })
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: CookieResponse,
  ) {
    await this.access.logout(request.user.sessionId);
    response.setHeader('Set-Cookie', buildClearSessionCookieHeader());
  }
}
