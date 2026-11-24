import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Role as Perfil } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest as RequisicaoAutenticada } from '../access/access.types';
import { ServicoAtendimentosAgenda } from './agenda-atendimentos.service';
import { ServicoFrequenciaAgenda } from './agenda-frequencia.service';
import { ServicoRecorrenciasAgenda } from './agenda-recorrencias.service';

@Roles(Perfil.ADMIN, Perfil.PARTNER)
@Controller('sessions')
export class ControladorAgenda {
  constructor(
    private readonly atendimentos: ServicoAtendimentosAgenda,
    private readonly recorrencias: ServicoRecorrenciasAgenda,
    private readonly frequencia: ServicoFrequenciaAgenda,
  ) {}

  @Get()
  listar(@Req() requisicao: RequisicaoAutenticada, @Query() consulta: unknown) {
    return this.atendimentos.listarAtendimentos(requisicao.user, consulta);
  }

  @Post()
  @HttpCode(201)
  criar(@Req() requisicao: RequisicaoAutenticada, @Body() corpo: unknown) {
    return this.atendimentos.criarAtendimento(requisicao.user, corpo);
  }

  @Roles(Perfil.ADMIN)
  @Post('series')
  @HttpCode(201)
  criarSerie(@Req() requisicao: RequisicaoAutenticada, @Body() corpo: unknown) {
    return this.recorrencias.criarSerieRecorrente(requisicao.user, corpo);
  }

  @Patch(':sessionId')
  remarcar(
    @Req() requisicao: RequisicaoAutenticada,
    @Param('sessionId') idAtendimento: string,
    @Body() corpo: unknown,
  ) {
    return this.atendimentos.remarcarAtendimento(requisicao.user, idAtendimento, corpo);
  }

  @Patch(':sessionId/status')
  alterarStatus(
    @Req() requisicao: RequisicaoAutenticada,
    @Param('sessionId') idAtendimento: string,
    @Body() corpo: unknown,
  ) {
    return this.frequencia.alterarStatus(requisicao.user, idAtendimento, corpo);
  }

  @Get(':sessionId/status-history')
  listarHistoricoStatus(
    @Req() requisicao: RequisicaoAutenticada,
    @Param('sessionId') idAtendimento: string,
  ) {
    return this.frequencia.listarHistoricoStatus(requisicao.user, idAtendimento);
  }

  @Post(':sessionId/cancel')
  @HttpCode(200)
  cancelar(
    @Req() requisicao: RequisicaoAutenticada,
    @Param('sessionId') idAtendimento: string,
    @Body() corpo?: unknown,
  ) {
    return this.frequencia.cancelarAtendimento(requisicao.user, idAtendimento, corpo);
  }
}
