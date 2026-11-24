import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public, Roles } from './access.decorators';
import { AccessService } from './access.service';
import { AuthenticatedRequest } from './access.types';

@Controller('auth')
export class AccessController {
  constructor(private readonly access: AccessService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) { return this.access.login(body); }

  @Roles(Role.ADMIN, Role.PARTNER)
  @Get('me')
  me(@Req() request: AuthenticatedRequest) {
    const { professionalId, name, role } = request.user;
    return { id: professionalId, name, role };
  }

  @Roles(Role.ADMIN, Role.PARTNER)
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: AuthenticatedRequest) { await this.access.logout(request.user.sessionId); }
}
