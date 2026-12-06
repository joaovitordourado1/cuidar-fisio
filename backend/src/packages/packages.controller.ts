import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role as Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { PackagesService } from './packages.service';

@Roles(Role.ADMIN, Role.USER, Role.PARTNER)
@ApiTags('Pacotes')
@ApiBearerAuth()
@Controller('packages')
export class PackagesController {
  constructor(private readonly packages: PackagesService) {}

  @ApiOperation({
    summary: 'Listar pacotes e saldo de sessões (presenças e faltas contabilizadas no convênio)',
  })
  @ApiQuery({ name: 'patientId', required: false, type: String })
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    return this.packages.listPackages(request.user, query);
  }

  @ApiOperation({ summary: 'Consultar saldo e histórico de consumo de um pacote específico' })
  @Get(':packageId')
  @Header('Cache-Control', 'no-store')
  get(@Req() request: AuthenticatedRequest, @Param('packageId') packageId: string) {
    return this.packages.getPackage(request.user, packageId);
  }

  @Roles(Role.ADMIN, Role.USER)
  @ApiOperation({
    summary: 'Criar pacote de sessões para um paciente (PRIVATE ou HEALTH_PLAN, sem dados financeiros)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      example: {
        patientId: '33333333-3333-4333-8333-333333333333',
        totalSessions: 10,
        coverageType: 'HEALTH_PLAN',
      },
    },
  })
  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.packages.createPackage(request.user, body);
  }
}
