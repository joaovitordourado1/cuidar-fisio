import { Body, Controller, Get, Header, Param, Post, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Perfis } from '../access/access.decorators';
import { RequisicaoAutenticada } from '../access/access.types';
import { ServicoAvaliacoes } from './assessments.service';

@Perfis(Role.ADMIN, Role.PARTNER)
@Controller('patients/:patientId/assessments')
export class ControladorAvaliacoes {
  constructor(private readonly avaliacoes: ServicoAvaliacoes) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Param('patientId') idPaciente: string, @Req() requisicao: RequisicaoAutenticada, @Query() consulta: Record<string, unknown>) {
    return this.avaliacoes.listar(idPaciente, requisicao.user, consulta);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  criar(@Param('patientId') idPaciente: string, @Req() requisicao: RequisicaoAutenticada, @Body() corpo: unknown) {
    return this.avaliacoes.criar(idPaciente, requisicao.user, corpo);
  }
}
