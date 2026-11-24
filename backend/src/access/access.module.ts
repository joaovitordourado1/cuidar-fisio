import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ControladorAcesso } from './access.controller';
import { GuardaAcesso } from './access.guard';
import { ServicoAcesso } from './access.service';
import { FiltroErrosHttp } from './http-error.filter';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 10 }])],
  controllers: [ControladorAcesso],
  providers: [ServicoAcesso, { provide: APP_GUARD, useClass: GuardaAcesso }, { provide: APP_FILTER, useClass: FiltroErrosHttp }],
})
export class ModuloAcesso {}
