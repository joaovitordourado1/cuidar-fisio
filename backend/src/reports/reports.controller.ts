import { Controller, Get, Header, Param, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role as Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { OperationalReportsService } from './reports.service';

@Roles(Role.ADMIN, Role.USER, Role.PARTNER)
@ApiTags('Frequência e Relatórios Operacionais')
@ApiBearerAuth()
@Controller()
export class OperationalReportsController {
  constructor(private readonly reports: OperationalReportsService) {}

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
  listHistoryAttendance(
    @Param('patientId') patientId: string,
    @Req() request: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    return this.reports.listHistoryAttendancePatient(
      patientId,
      request.user,
      query,
    );
  }

  @ApiOperation({
    summary:
      'Consultar histórico completo e paginado de sessões do paciente por período e status, independente da agenda',
  })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'fromDate', required: false, type: String, description: 'Data inicial YYYY-MM-DD' })
  @ApiQuery({ name: 'toDate', required: false, type: String, description: 'Data final YYYY-MM-DD' })
  @ApiQuery({ name: 'date', required: false, type: String, description: 'Dia único YYYY-MM-DD' })
  @ApiQuery({ name: 'status', required: false, enum: ['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED'] })
  @Get('patients/:patientId/sessions')
  @Header('Cache-Control', 'no-store')
  listPatientSessions(
    @Param('patientId') patientId: string,
    @Req() request: AuthenticatedRequest,
    @Query() query: unknown,
  ) {
    return this.reports.listPatientSessions(patientId, request.user, query);
  }

  @ApiOperation({
    summary:
      'Listar sessões realizadas (COMPLETED) pendentes de evolução clínica no escopo da profissional autenticada',
  })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  @ApiQuery({ name: 'professionalId', required: false, type: String })
  @Get('sessions/pending-evolutions')
  @Header('Cache-Control', 'no-store')
  listPendingEvolutions(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    return this.reports.listPendingEvolutions(request.user, query);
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
  getSummaryWeekly(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    return this.reports.getSummaryWeekly(request.user, query);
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
  getSummaryMonthly(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    return this.reports.getSummaryMonthly(request.user, query);
  }
}
