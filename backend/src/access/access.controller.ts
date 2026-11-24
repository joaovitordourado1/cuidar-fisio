import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Publico, Perfis } from './access.decorators';
import { ServicoAcesso } from './access.service';
import { RequisicaoAutenticada } from './access.types';

@Controller('auth')
export class ControladorAcesso {
  constructor(private readonly acesso: ServicoAcesso) {}

  @Publico()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  entrar(@Body() corpo: unknown) { return this.acesso.entrar(corpo); }

  @Perfis(Role.ADMIN, Role.PARTNER)
  @Get('me')
  perfilAtual(@Req() requisicao: RequisicaoAutenticada) {
    const { professionalId: idProfissional, name: nome, role: perfil } = requisicao.user;
    return { id: idProfissional, name: nome, role: perfil };
  }

  @Perfis(Role.ADMIN, Role.PARTNER)
  @Post('logout')
  @HttpCode(204)
  async sair(@Req() requisicao: RequisicaoAutenticada) { await this.acesso.sair(requisicao.user.sessionId); }
}
