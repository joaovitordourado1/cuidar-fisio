import { Body, Controller, Get, Header, Headers, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { FinanceService } from './finance.service';

@Roles(Role.USER)
@ApiTags('Financeiro')
@ApiBearerAuth()
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @ApiOperation({ summary: 'Consultar resumo financeiro operacional e conciliação mensal (exclusivo administradora)' })
  @ApiQuery({ name: 'month', required: false, type: String, description: 'Mês YYYY-MM' })
  @ApiResponse({ status: 200, description: 'Resumo financeiro mensal.' })
  @ApiResponse({ status: 403, description: 'Acesso negado à parceira.' })
  @Get()
  @Header('Cache-Control', 'no-store')
  getFinance(@Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.finance.getReconciliation(req.user, query);
  }

  @ApiOperation({ summary: 'Listar títulos financeiros manuais (a receber e a pagar) com liquidações e estornos' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'competenceMonth', required: false, type: String })
  @ApiQuery({ name: 'direction', required: false, enum: ['RECEIVABLE', 'PAYABLE'] })
  @ApiQuery({ name: 'category', required: false, enum: ['PATIENT_BILLING', 'CLINIC_TRANSFER', 'PARTNER_PAYMENT', 'OPERATIONAL_EXPENSE'] })
  @ApiQuery({ name: 'status', required: false, enum: ['OPEN', 'PARTIAL', 'SETTLED'] })
  @ApiQuery({ name: 'patientId', required: false, type: String })
  @Get('entries')
  @Header('Cache-Control', 'no-store')
  listEntries(@Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.finance.listEntries(req.user, query);
  }

  @ApiOperation({ summary: 'Criar título manual a receber ou a pagar (centavos inteiros, chave de idempotência opcional)' })
  @Post('entries')
  @Header('Cache-Control', 'no-store')
  createEntry(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.finance.createEntry(req.user, body, idempotencyKey);
  }

  @ApiOperation({ summary: 'Registrar liquidação parcial ou total (recebimento, repasse ou pagamento manual)' })
  @Post('entries/:entryId/settlements')
  @Header('Cache-Control', 'no-store')
  createSettlement(
    @Req() req: AuthenticatedRequest,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.finance.createSettlement(req.user, entryId, body, idempotencyKey);
  }

  @ApiOperation({ summary: 'Registrar estorno auditado preservando o histórico de liquidações' })
  @Post('entries/:entryId/reversals')
  @Header('Cache-Control', 'no-store')
  createReversal(
    @Req() req: AuthenticatedRequest,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.finance.createReversal(req.user, entryId, body, idempotencyKey);
  }

  @ApiOperation({ summary: 'Consultar relatório de conciliação mensal separando produção por competência e caixa por data' })
  @ApiQuery({ name: 'month', required: false, type: String, description: 'Mês YYYY-MM' })
  @Get('reports/reconciliation')
  @Header('Cache-Control', 'no-store')
  getReconciliation(@Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.finance.getReconciliation(req.user, query);
  }
}
