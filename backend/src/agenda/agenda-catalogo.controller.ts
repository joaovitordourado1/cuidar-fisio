import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Controller, Get } from '@nestjs/common';
import { Role as Perfil } from '@prisma/client';
import { Perfis } from '../access/access.decorators';
import { ServicoPrisma } from '../prisma/prisma.service';

@Perfis(Perfil.ADMIN, Perfil.PARTNER)
@ApiTags('Agenda')
@ApiBearerAuth()
@Controller()
export class ControladorCatalogoAgenda {
  constructor(private readonly prisma: ServicoPrisma) {}

  @Get('professionals')
  async listarProfissionais() {
    const itens = await this.prisma.professional.findMany({
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
    return { items: itens };
  }
}
