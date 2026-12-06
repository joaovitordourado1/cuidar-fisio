import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Controller, Get } from '@nestjs/common';
import { Role as Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { PrismaService } from '../prisma/prisma.service';

@Roles(Role.ADMIN, Role.USER, Role.PARTNER)
@ApiTags('Agenda')
@ApiBearerAuth()
@Controller()
export class AgendaCatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('professionals')
  async listProfessionals() {
    const items = await this.prisma.professional.findMany({
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
    return { items: items };
  }
}
