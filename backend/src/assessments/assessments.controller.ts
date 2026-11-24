import { Body, Controller, Get, Header, Param, Post, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { AssessmentsService } from './assessments.service';

@Roles(Role.ADMIN, Role.PARTNER)
@Controller('patients/:patientId/assessments')
export class AssessmentsController {
  constructor(private readonly assessments: AssessmentsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('patientId') patientId: string, @Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.assessments.list(patientId, request.user, query);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Param('patientId') patientId: string, @Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.assessments.create(patientId, request.user, body);
  }
}
