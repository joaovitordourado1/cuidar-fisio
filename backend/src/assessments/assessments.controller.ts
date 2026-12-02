import { ApiTags, ApiBearerAuth, ApiQuery, ApiBody } from '@nestjs/swagger';
import { assessment } from '../documentation/examples';
import { Body, Controller, Get, Header, Param, Post, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { AssessmentsService } from './assessments.service';

@Roles(Role.ADMIN, Role.USER, Role.PARTNER)
@ApiTags('Avaliações')
@ApiBearerAuth()
@Controller('patients/:patientId/assessments')
export class AssessmentsController {
  constructor(private readonly assessments: AssessmentsService) {}

  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('patientId') patientId: string, @Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.assessments.list(patientId, request.user, query);
  }

  @ApiBody({ description: 'Modelos demonstrativos MOTOR e RESPIRATORY.', schema: { type: 'object', example: assessment } })
  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Param('patientId') patientId: string, @Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.assessments.create(patientId, request.user, body);
  }

  @ApiBody({ description: 'Retificação auditável da avaliação com versão esperada e justificativa obrigatória.', schema: { type: 'object', required: ['expectedVersion', 'reason', 'assessmentDate', 'complaint', 'specific'] } })
  @Post(':assessmentId/amendments')
  @Header('Cache-Control', 'no-store')
  amend(
    @Param('patientId') patientId: string,
    @Param('assessmentId') assessmentId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.assessments.amendAssessment(patientId, assessmentId, request.user, body);
  }
}

@Roles(Role.ADMIN, Role.USER, Role.PARTNER)
@ApiTags('Evoluções')
@ApiBearerAuth()
@Controller('patients/:patientId/evolutions')
export class EvolutionsController {
  constructor(private readonly assessments: AssessmentsService) {}

  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('patientId') patientId: string, @Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.assessments.listEvolutions(patientId, req.user, query);
  }

  @Get('sessions')
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  @Header('Cache-Control', 'no-store')
  sessions(@Param('patientId') patientId: string, @Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.assessments.listEvolutionSessions(patientId, req.user, query);
  }

  @ApiBody({ schema: { type: 'object', required: ['sessionId', 'evolutionDate', 'notes'], properties: {
    sessionId: { type: 'string', format: 'uuid' },
    evolutionDate: { type: 'string', format: 'date' },
    notes: { type: 'string', minLength: 1, maxLength: 2000 },
  } } })
  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Param('patientId') patientId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.assessments.createEvolution(patientId, req.user, body);
  }

  @ApiBody({ schema: { type: 'object', required: ['expectedVersion', 'reason', 'evolutionDate', 'notes'], properties: {
    expectedVersion: { type: 'integer', minimum: 1 },
    reason: { type: 'string', minLength: 3, maxLength: 500 },
    evolutionDate: { type: 'string', format: 'date' },
    notes: { type: 'string', minLength: 1, maxLength: 2000 },
  } } })
  @Post(':evolutionId/amendments')
  @Header('Cache-Control', 'no-store')
  amend(
    @Param('patientId') patientId: string,
    @Param('evolutionId') evolutionId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.assessments.amendEvolution(patientId, evolutionId, req.user, body);
  }
}
