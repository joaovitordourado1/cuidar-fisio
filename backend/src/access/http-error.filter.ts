import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';

const DEFAULT_ERRORS: Record<number, [string, string]> = {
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
export class HttpErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const response = exception instanceof HttpException ? exception.getResponse() : undefined;
    const supplied = typeof response === 'object' && response !== null && 'error' in response
      ? (response as { error?: { code?: unknown; message?: unknown; details?: unknown } }).error : undefined;
    const [code, message] = DEFAULT_ERRORS[status] || ['INTERNAL_ERROR', 'Erro interno.'];
    const error = supplied && typeof supplied.code === 'string' && typeof supplied.message === 'string' && Array.isArray(supplied.details)
      ? supplied : { code: code, message: message, details: [] };
    host.switchToHttp().getResponse<{ status: (value: number) => { json: (body: unknown) => void } }>()
      .status(status).json({ error: error });
  }
}
