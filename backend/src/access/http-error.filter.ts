import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';

const ERROS_PADRAO: Record<number, [string, string]> = {
  400: ['VALIDATION_ERROR', 'Dados inválidos.'],
  401: ['UNAUTHENTICATED', 'Autenticação necessária.'],
  403: ['FORBIDDEN', 'Acesso negado.'],
  404: ['NOT_FOUND', 'Recurso não encontrado.'],
  409: ['SCHEDULE_CONFLICT', 'Horário indisponível para a profissional.'],
  429: ['TOO_MANY_REQUESTS', 'Muitas tentativas. Tente novamente mais tarde.'],
  501: ['NOT_IMPLEMENTED', 'Funcionalidade ainda não implementada.'],
  503: ['SERVICE_UNAVAILABLE', 'Serviço indisponível.'],
};

@Catch()
export class FiltroErrosHttp implements ExceptionFilter {
  catch(excecao: unknown, hospedeiro: ArgumentsHost) {
    const status = excecao instanceof HttpException ? excecao.getStatus() : 500;
    const resposta = excecao instanceof HttpException ? excecao.getResponse() : undefined;
    const supplied = typeof resposta === 'object' && resposta !== null && 'error' in resposta
      ? (resposta as { error?: { code?: unknown; message?: unknown; details?: unknown } }).error : undefined;
    const [codigo, mensagem] = ERROS_PADRAO[status] || ['INTERNAL_ERROR', 'Erro interno.'];
    const erro = supplied && typeof supplied.code === 'string' && typeof supplied.message === 'string' && Array.isArray(supplied.details)
      ? supplied : { code: codigo, message: mensagem, details: [] };
    hospedeiro.switchToHttp().getResponse<{ status: (valor: number) => { json: (corpo: unknown) => void } }>()
      .status(status).json({ error: erro });
  }
}
