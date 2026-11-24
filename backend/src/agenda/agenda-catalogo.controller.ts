import { Controller, Get } from '@nestjs/common';
import { Role as Perfil } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { PrismaService as ServicoPrisma } from '../prisma/prisma.service';

@Roles(Perfil.ADMIN, Perfil.PARTNER)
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
