import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery, ApiBody } from '@nestjs/swagger';
import { atendimento, horario } from '../documentacao/exemplos';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Role as Perfil } from '@prisma/client';
import { Perfis } from '../access/access.decorators';
import { RequisicaoAutenticada } from '../access/access.types';
import { ServicoAtendimentosAgenda } from './agenda-atendimentos.service';
import { ServicoFrequenciaAgenda } from './agenda-frequencia.service';
import { ServicoRecorrenciasAgenda } from './agenda-recorrencias.service';

@Perfis(Perfil.ADMIN, Perfil.PARTNER)
@ApiTags('Agenda')
@ApiBearerAuth()
@Controller('sessions')
export class ControladorAgenda {
  constructor(
    private readonly atendimentos: ServicoAtendimentosAgenda,
    private readonly recorrencias: ServicoRecorrenciasAgenda,
    private readonly frequencia: ServicoFrequenciaAgenda,
  ) {}

  @ApiOperation({ summary: 'Consultar por semana, data ou intervalo de início e fim' })
  @ApiQuery({ name: 'week', required: false, type: String, description: 'Data de referência no formato YYYY-MM-DD' })
  @ApiQuery({ name: 'date', required: false, type: String })
  @ApiQuery({ name: 'from', required: false, type: String })
  @ApiQuery({ name: 'to', required: false, type: String })
  @ApiQuery({ name: 'timeZone', required: false, type: String })
  @ApiQuery({ name: 'professionalId', required: false, type: String })
  @ApiQuery({ name: 'patientId', required: false, type: String })
  @ApiQuery({ name: 'seriesId', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @Get()
  listar(@Req() requisicao: RequisicaoAutenticada, @Query() consulta: unknown) {
    return this.atendimentos.listarAtendimentos(requisicao.user, consulta);
  }

  @ApiBody({ description: 'Escolha um horário futuro livre. packageId é opcional.', schema: { type: 'object', example: atendimento } })
  @Post()
  @HttpCode(201)
  criar(@Req() requisicao: RequisicaoAutenticada, @Body() corpo: unknown) {
    return this.atendimentos.criarAtendimento(requisicao.user, corpo);
  }

  @Perfis(Perfil.ADMIN)
  @ApiBody({ description: 'Série semanal de 1 a 3 meses. Requer perfil ADMIN.', schema: { type: 'object', example: { ...atendimento, repeatMonths: 1 } } })
  @Post('series')
  @HttpCode(201)
  criarSerie(@Req() requisicao: RequisicaoAutenticada, @Body() corpo: unknown) {
    return this.recorrencias.criarSerieRecorrente(requisicao.user, corpo);
  }

  @ApiBody({ description: 'Use SINGLE, THIS_AND_FUTURE ou ALL.', schema: { type: 'object', example: { ...horario, scope: 'SINGLE' } } })
  @Patch(':sessionId')
  remarcar(
    @Req() requisicao: RequisicaoAutenticada,
    @Param('sessionId') idAtendimento: string,
    @Body() corpo: unknown,
  ) {
    return this.atendimentos.remarcarAtendimento(requisicao.user, idAtendimento, corpo);
  }

  @ApiBody({ description: 'Status válidos são CONFIRMED, COMPLETED, MISSED e CANCELLED. Administradora pode enviar correction: true para corrigir status e ajustar o consumo do pacote.', schema: { type: 'object', example: { status: 'COMPLETED' } } })
  @Patch(':sessionId/status')
  alterarStatus(
    @Req() requisicao: RequisicaoAutenticada,
    @Param('sessionId') idAtendimento: string,
    @Body() corpo: unknown,
  ) {
    return this.frequencia.alterarStatus(requisicao.user, idAtendimento, corpo);
  }

  @Perfis(Perfil.ADMIN)
  @ApiOperation({ summary: 'Corrigir status de sessão encerrada e ajustar consumo do pacote em transação' })
  @ApiBody({ schema: { type: 'object', example: { status: 'CANCELLED' } } })
  @Patch(':sessionId/status/correction')
  corrigirStatus(
    @Req() requisicao: RequisicaoAutenticada,
    @Param('sessionId') idAtendimento: string,
    @Body() corpo: unknown,
  ) {
    const entrada =
      corpo && typeof corpo === 'object' && !Array.isArray(corpo)
        ? { ...(corpo as Record<string, unknown>), correction: true }
        : corpo;
    return this.frequencia.alterarStatus(requisicao.user, idAtendimento, entrada);
  }

  @Get(':sessionId/status-history')
  listarHistoricoStatus(
    @Req() requisicao: RequisicaoAutenticada,
    @Param('sessionId') idAtendimento: string,
  ) {
    return this.frequencia.listarHistoricoStatus(requisicao.user, idAtendimento);
  }

  @ApiBody({ required: false, schema: { type: 'object', example: { scope: 'SINGLE' } } })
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
