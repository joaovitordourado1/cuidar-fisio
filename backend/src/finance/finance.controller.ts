import { Controller, Get, NotImplementedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';

// O controle já protege o recurso, embora os dados financeiros ainda não existam.
@Roles(Role.ADMIN)
@Controller('finance')
export class FinanceController {
  @Get()
  getFinance() {
    throw new NotImplementedException({ error: { code: 'NOT_IMPLEMENTED', message: 'Financeiro ainda não implementado.', details: [] } });
  }
}
