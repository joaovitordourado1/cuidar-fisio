import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Controller, Get, NotImplementedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Perfis } from '../access/access.decorators';

// O controle já protege o recurso, embora os dados financeiros ainda não existam.
@Perfis(Role.ADMIN)
@ApiTags('Financeiro')
@ApiBearerAuth()
@Controller('finance')
export class ControladorFinanceiro {
  @ApiOperation({ summary: 'Verificar acesso ao financeiro (funcionalidade pendente)' })
  @ApiResponse({ status: 501, description: 'Funcionalidade ainda não implementada para a administradora.' })
  @ApiResponse({ status: 403, description: 'Acesso negado à parceira.' })
  @Get()
  obterFinanceiro() {
    throw new NotImplementedException({ error: { code: 'NOT_IMPLEMENTED', message: 'Financeiro ainda não implementado.', details: [] } });
  }
}
