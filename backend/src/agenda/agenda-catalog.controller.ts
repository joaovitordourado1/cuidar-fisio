import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Controller, Get, Req } from '@nestjs/common';
import { Role as Role } from '@prisma/client';
import { Roles } from '../access/access.decorators';
import { AuthenticatedRequest } from '../access/access.types';
import { requireClinicId } from '../access/roles.policy';
import { PrismaService } from '../prisma/prisma.service';

@Roles(Role.USER, Role.PARTNER)
@ApiTags('Agenda')
@ApiBearerAuth()
@Controller()
export class AgendaCatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('professionals')
  async listProfessionals(@Req() request: AuthenticatedRequest) {
    const clinicId = requireClinicId(request.user);
    const items = await this.prisma.professional.findMany({
      where: { clinicId },
      select: { id: true, name: true, role: true },
      orderBy: { name: 'asc' },
    });
    return { items: items };
  }
}
