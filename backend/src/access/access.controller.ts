import { ApiTags, ApiBody, ApiBearerAuth } from '@nestjs/swagger';
import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Publico, Perfis } from './access.decorators';
import { ServicoAcesso } from './access.service';
import { RequisicaoAutenticada } from './access.types';

@ApiTags('Acesso')
@Controller('auth')
export class ControladorAcesso {
  constructor(private readonly acesso: ServicoAcesso) {}

  @Publico()
  @UseGuards(ThrottlerGuard)
  @ApiBody({ schema: { type: 'object', example: { email: 'admin@example.test', password: 'CuidarDemo123!' } } })
  @Post('login')
  @HttpCode(200)
  entrar(@Body() corpo: unknown) { return this.acesso.entrar(corpo); }

  @Perfis(Role.ADMIN, Role.PARTNER)
  @ApiBearerAuth()
  @Get('me')
  perfilAtual(@Req() requisicao: RequisicaoAutenticada) {
    const { professionalId: idProfissional, name: nome, role: perfil } = requisicao.user;
    return { id: idProfissional, name: nome, role: perfil };
  }

  @Perfis(Role.ADMIN, Role.PARTNER)
  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(204)
  async sair(@Req() requisicao: RequisicaoAutenticada) { await this.acesso.sair(requisicao.user.sessionId); }
}
