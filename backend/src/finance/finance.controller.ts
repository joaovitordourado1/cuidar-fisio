import { Controller, Get, NotImplementedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Perfis } from '../access/access.decorators';

// O controle já protege o recurso, embora os dados financeiros ainda não existam.
@Perfis(Role.ADMIN)
@Controller('finance')
export class ControladorFinanceiro {
  @Get()
  obterFinanceiro() {
    throw new NotImplementedException({ error: { code: 'NOT_IMPLEMENTED', message: 'Financeiro ainda não implementado.', details: [] } });
  }
}
