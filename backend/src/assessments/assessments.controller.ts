import { ApiTags, ApiBearerAuth, ApiQuery, ApiBody } from '@nestjs/swagger';
import { avaliacao } from '../documentacao/exemplos';
import { Body, Controller, Get, Header, Param, Post, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Perfis } from '../access/access.decorators';
import { RequisicaoAutenticada } from '../access/access.types';
import { ServicoAvaliacoes } from './assessments.service';

@Perfis(Role.ADMIN, Role.PARTNER)
@ApiTags('Avaliações')
@ApiBearerAuth()
@Controller('patients/:patientId/assessments')
export class ControladorAvaliacoes {
  constructor(private readonly avaliacoes: ServicoAvaliacoes) {}

  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Param('patientId') idPaciente: string, @Req() requisicao: RequisicaoAutenticada, @Query() consulta: Record<string, unknown>) {
    return this.avaliacoes.listar(idPaciente, requisicao.user, consulta);
  }

  @ApiBody({ description: 'Modelos demonstrativos MOTOR e RESPIRATORY.', schema: { type: 'object', example: avaliacao } })
  @Post()
  @Header('Cache-Control', 'no-store')
  criar(@Param('patientId') idPaciente: string, @Req() requisicao: RequisicaoAutenticada, @Body() corpo: unknown) {
    return this.avaliacoes.criar(idPaciente, requisicao.user, corpo);
  }
}

@Perfis(Role.ADMIN, Role.PARTNER)
@ApiTags('Evoluções')
@ApiBearerAuth()
@Controller('patients/:patientId/evolutions')
export class ControladorEvolucoes {
  constructor(private readonly avaliacoes: ServicoAvaliacoes) {}

  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Param('patientId') idPaciente: string, @Req() req: RequisicaoAutenticada, @Query() consulta: Record<string, unknown>) {
    return this.avaliacoes.listarEvolucoes(idPaciente, req.user, consulta);
  }

  @Get('sessions')
  @Header('Cache-Control', 'no-store')
  sessoes(@Param('patientId') idPaciente: string, @Req() req: RequisicaoAutenticada) {
    return this.avaliacoes.listarSessoesParaEvolucao(idPaciente, req.user);
  }

  @ApiBody({ schema: { type: 'object', required: ['sessionId', 'evolutionDate', 'notes'], properties: {
    sessionId: { type: 'string', format: 'uuid' },
    evolutionDate: { type: 'string', format: 'date' },
    notes: { type: 'string', minLength: 1, maxLength: 2000 },
  } } })
  @Post()
  @Header('Cache-Control', 'no-store')
  criar(@Param('patientId') idPaciente: string, @Req() req: RequisicaoAutenticada, @Body() corpo: unknown) {
    return this.avaliacoes.criarEvolucao(idPaciente, req.user, corpo);
  }
}
