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
import { Role as Perfil } from '@prisma/client';
import { Perfis } from '../access/access.decorators';
import { RequisicaoAutenticada } from '../access/access.types';
import { ServicoPacotes } from './pacotes.service';

@Perfis(Perfil.ADMIN, Perfil.PARTNER)
@ApiTags('Pacotes')
@ApiBearerAuth()
@Controller('packages')
export class ControladorPacotes {
  constructor(private readonly pacotes: ServicoPacotes) {}

  @ApiOperation({
    summary: 'Listar pacotes e saldo de sessões (presenças e faltas contabilizadas no convênio)',
  })
  @ApiQuery({ name: 'patientId', required: false, type: String })
  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Req() requisicao: RequisicaoAutenticada, @Query() consulta: unknown) {
    return this.pacotes.listarPacotes(requisicao.user, consulta);
  }

  @ApiOperation({ summary: 'Consultar saldo e histórico de consumo de um pacote específico' })
  @Get(':packageId')
  @Header('Cache-Control', 'no-store')
  obter(@Req() requisicao: RequisicaoAutenticada, @Param('packageId') idPacote: string) {
    return this.pacotes.obterPacote(requisicao.user, idPacote);
  }

  @Perfis(Perfil.ADMIN)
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
  criar(@Req() requisicao: RequisicaoAutenticada, @Body() corpo: unknown) {
    return this.pacotes.criarPacote(requisicao.user, corpo);
  }
}
