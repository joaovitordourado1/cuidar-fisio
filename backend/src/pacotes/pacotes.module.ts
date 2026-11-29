import { Module } from '@nestjs/common';
import { ControladorPacotes } from './pacotes.controller';
import { ServicoPacotes } from './pacotes.service';

@Module({
  controllers: [ControladorPacotes],
  providers: [ServicoPacotes],
  exports: [ServicoPacotes],
})
export class ModuloPacotes {}
