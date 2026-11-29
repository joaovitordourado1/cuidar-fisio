import { Module } from '@nestjs/common';
import { ControladorRelatoriosOperacionais } from './relatorios.controller';
import { ServicoRelatoriosOperacionais } from './relatorios.service';

@Module({
  controllers: [ControladorRelatoriosOperacionais],
  providers: [ServicoRelatoriosOperacionais],
  exports: [ServicoRelatoriosOperacionais],
})
export class ModuloRelatoriosOperacionais {}
