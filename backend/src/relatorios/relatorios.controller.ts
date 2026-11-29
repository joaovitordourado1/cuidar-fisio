import { Controller, Get, Header, Param, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role as Perfil } from '@prisma/client';
import { Perfis } from '../access/access.decorators';
import { RequisicaoAutenticada } from '../access/access.types';
import { ServicoRelatoriosOperacionais } from './relatorios.service';

@Perfis(Perfil.ADMIN, Perfil.PARTNER)
@ApiTags('Frequência e Relatórios Operacionais')
@ApiBearerAuth()
@Controller()
export class ControladorRelatoriosOperacionais {
  constructor(private readonly relatorios: ServicoRelatoriosOperacionais) {}

  @ApiOperation({
    summary:
      'Consultar histórico paginado de datas de comparecimento (COMPLETED) do paciente para atestado, com filtro opcional a partir de uma data (fromDate) ou dia específico (date)',
  })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'fromDate', required: false, type: String, description: 'Data inicial YYYY-MM-DD (a partir deste dia)' })
  @ApiQuery({ name: 'toDate', required: false, type: String, description: 'Data final YYYY-MM-DD' })
  @ApiQuery({ name: 'date', required: false, type: String, description: 'Dia único YYYY-MM-DD' })
  @Get('patients/:patientId/attendance-history')
  @Header('Cache-Control', 'no-store')
  listarHistoricoPresenca(
    @Param('patientId') idPaciente: string,
    @Req() requisicao: RequisicaoAutenticada,
    @Query() consulta: unknown,
  ) {
    return this.relatorios.listarHistoricoPresencaPaciente(
      idPaciente,
      requisicao.user,
      consulta,
    );
  }

  @ApiOperation({
    summary:
      'Consultar resumo semanal operacional (realizados, faltas e desmarcações), respeitando o escopo da profissional e sem valores financeiros',
  })
  @ApiQuery({ name: 'week', required: false, type: String, description: 'Data de referência YYYY-MM-DD' })
  @ApiQuery({ name: 'timeZone', required: false, type: String })
  @ApiQuery({ name: 'professionalId', required: false, type: String })
  @Get('reports/weekly-summary')
  @Header('Cache-Control', 'no-store')
  obterResumoSemanal(@Req() requisicao: RequisicaoAutenticada, @Query() consulta: unknown) {
    return this.relatorios.obterResumoSemanal(requisicao.user, consulta);
  }

  @ApiOperation({
    summary:
      'Consultar totais operacionais do mês (realizados, faltas, desmarcações e confirmados), sem valores financeiros',
  })
  @ApiQuery({ name: 'month', required: false, type: String, description: 'Mês de referência YYYY-MM' })
  @ApiQuery({ name: 'timeZone', required: false, type: String })
  @ApiQuery({ name: 'professionalId', required: false, type: String })
  @Get('reports/monthly-summary')
  @Header('Cache-Control', 'no-store')
  obterResumoMensal(@Req() requisicao: RequisicaoAutenticada, @Query() consulta: unknown) {
    return this.relatorios.obterResumoMensal(requisicao.user, consulta);
  }
}
