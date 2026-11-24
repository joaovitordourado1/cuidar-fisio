import { ApiTags } from '@nestjs/swagger';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ServicoPrisma } from '../prisma/prisma.service';
import { Publico } from '../access/access.decorators';

@Publico()
@ApiTags('Saúde')
@Controller('health')
export class ControladorSaude {
  constructor(private readonly prisma: ServicoPrisma) {}

  @Get()
  async verificar() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'ok' };
    } catch {
      throw new ServiceUnavailableException({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Banco de dados indisponível.', details: [] },
      });
    }
  }
}
