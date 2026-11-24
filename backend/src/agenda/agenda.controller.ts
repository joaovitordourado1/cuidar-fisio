import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { AgendaService } from './agenda.service';

@Roles(Role.ADMIN, Role.PARTNER)
@Controller('sessions')
export class AgendaController {
  constructor(private readonly agenda: AgendaService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    return this.agenda.listSessions(request.user, query);
  }

  @Post()
  @HttpCode(201)
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.agenda.createSession(request.user, body);
  }

  @Roles(Role.ADMIN)
  @Post('series')
  @HttpCode(201)
  createSeries(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.agenda.createRecurringSeries(request.user, body);
  }

  @Patch(':sessionId')
  reschedule(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') sessionId: string,
    @Body() body: unknown,
  ) {
    return this.agenda.rescheduleSession(request.user, sessionId, body);
  }

  @Patch(':sessionId/status')
  updateStatus(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') sessionId: string,
    @Body() body: unknown,
  ) {
    return this.agenda.updateStatus(request.user, sessionId, body);
  }

  @Get(':sessionId/status-history')
  listStatusHistory(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') sessionId: string,
  ) {
    return this.agenda.listStatusChanges(request.user, sessionId);
  }

  @Post(':sessionId/cancel')
  @HttpCode(200)
  cancel(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId') sessionId: string,
    @Body() body?: unknown,
  ) {
    return this.agenda.cancelSession(request.user, sessionId, body);
  }
}
