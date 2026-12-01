import { ApiTags, ApiBody, ApiBearerAuth } from '@nestjs/swagger';
import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public, Roles } from './access.decorators';
import { AccessService } from './access.service';
import { AuthenticatedRequest } from './access.types';

@ApiTags('Acesso')
@Controller('auth')
export class AccessController {
  constructor(private readonly access: AccessService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @ApiBody({ schema: { type: 'object', example: { email: 'admin@example.test', password: 'CuidarDemo123!' } } })
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) { return this.access.login(body); }

  @Roles(Role.ADMIN, Role.PARTNER)
  @ApiBearerAuth()
  @Get('me')
  roleCurrent(@Req() request: AuthenticatedRequest) {
    const { professionalId: professionalId, name: name, role: role } = request.user;
    return { id: professionalId, name: name, role: role };
  }

  @Roles(Role.ADMIN, Role.PARTNER)
  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: AuthenticatedRequest) { await this.access.logout(request.user.sessionId); }
}
