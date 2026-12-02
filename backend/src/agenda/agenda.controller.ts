import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery, ApiBody } from '@nestjs/swagger';
import { appointment, timeHHMM } from '../documentation/examples';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Role as Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { AgendaAppointmentsService } from './agenda-appointments.service';
import { AgendaAttendanceService } from './agenda-attendance.service';
import { AgendaRecurrenceService } from './agenda-recurrence.service';

@Roles(Role.ADMIN, Role.USER, Role.PARTNER)
@ApiTags('Agenda')
@ApiBearerAuth()
@Controller('sessions')
export class AgendaController {
  constructor(
    private readonly appointments: AgendaAppointmentsService,
    private readonly recurrences: AgendaRecurrenceService,
    private readonly attendance: AgendaAttendanceService,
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
  list(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    return this.appointments.listAppointments(request.user, query);
  }

  @ApiBody({ description: 'Escolha um horário futuro livre e serviceLocation CLINIC ou HOME. packageId é opcional.', schema: { type: 'object', example: appointment } })
  @Post()
  @HttpCode(201)
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.appointments.createAppointment(request.user, body);
  }

  @Roles(Role.ADMIN, Role.USER)
  @ApiBody({ description: 'Série semanal de 1 a 3 meses com serviceLocation CLINIC ou HOME. Requer perfil ADMIN ou USER.', schema: { type: 'object', example: { ...appointment, repeatMonths: 1 } } })
  @Post('series')
  @HttpCode(201)
  createSeries(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.recurrences.createSeriesRecurring(request.user, body);
  }

  @ApiBody({ description: 'Use SINGLE, THIS_AND_FUTURE ou ALL.', schema: { type: 'object', example: { ...timeHHMM, scope: 'SINGLE' } } })
  @Patch(':sessionId')
  reschedule(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') appointmentId: string,
    @Body() body: unknown,
  ) {
    return this.appointments.rescheduleAppointment(request.user, appointmentId, body);
  }

  @ApiBody({ description: 'Status válidos são CONFIRMED, COMPLETED, MISSED e CANCELLED. Administradora pode enviar correction: true para corrigir status e ajustar o consumo do pacote.', schema: { type: 'object', example: { status: 'COMPLETED' } } })
  @Patch(':sessionId/status')
  changeStatus(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') appointmentId: string,
    @Body() body: unknown,
  ) {
    return this.attendance.changeStatus(request.user, appointmentId, body);
  }

  @Roles(Role.ADMIN, Role.USER)
  @ApiOperation({ summary: 'Corrigir status de sessão encerrada e ajustar consumo do pacote em transação' })
  @ApiBody({ schema: { type: 'object', example: { status: 'CANCELLED' } } })
  @Patch(':sessionId/status/correction')
  correctStatus(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') appointmentId: string,
    @Body() body: unknown,
  ) {
    const input =
      body && typeof body === 'object' && !Array.isArray(body)
        ? { ...(body as Record<string, unknown>), correction: true }
        : body;
    return this.attendance.changeStatus(request.user, appointmentId, input);
  }

  @Get(':sessionId/status-history')
  listHistoryStatus(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') appointmentId: string,
  ) {
    return this.attendance.listHistoryStatus(request.user, appointmentId);
  }

  @ApiOperation({ summary: 'Trocar pacote ou definir sessão avulsa; correções em sessões encerradas exigem administradora e justificativa' })
  @ApiBody({ schema: { type: 'object', example: { packageId: null, reason: 'Correção do vínculo' } } })
  @Patch(':sessionId/package')
  reassignPackage(@Req() request: AuthenticatedRequest, @Param('sessionId') id: string, @Body() body: unknown) {
    return this.attendance.reassignPackage(request.user, id, body);
  }

  @ApiOperation({ summary: 'Consultar histórico de alterações do pacote da sessão' })
  @Get(':sessionId/package-history')
  packageHistory(@Req() request: AuthenticatedRequest, @Param('sessionId') id: string) {
    return this.attendance.listPackageChanges(request.user, id);
  }

  @ApiBody({ required: false, schema: { type: 'object', example: { scope: 'SINGLE' } } })
  @Post(':sessionId/cancel')
  @HttpCode(200)
  cancel(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') appointmentId: string,
    @Body() body?: unknown,
  ) {
    return this.attendance.cancelAppointment(request.user, appointmentId, body);
  }
}
