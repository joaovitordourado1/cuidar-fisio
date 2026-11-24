import { Controller, Get } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { PrismaService } from '../prisma/prisma.service';

@Roles(Role.ADMIN, Role.PARTNER)
@Controller()
export class AgendaCatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('patients')
  async listPatients() {
    const items = await this.prisma.patient.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return { items };
  }

  @Get('professionals')
  async listProfessionals() {
    const items = await this.prisma.professional.findMany({
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
    return { items };
  }
}
