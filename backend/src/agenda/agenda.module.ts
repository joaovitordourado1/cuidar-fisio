import { Module } from '@nestjs/common';
import { ModuloPacotes } from '../pacotes/pacotes.module';
import { ServicoAtendimentosAgenda } from './agenda-atendimentos.service';
import { ControladorCatalogoAgenda } from './agenda-catalogo.controller';
import { ServicoConflitosAgenda } from './agenda-conflitos.service';
import { ServicoFrequenciaAgenda } from './agenda-frequencia.service';
import { ServicoRecorrenciasAgenda } from './agenda-recorrencias.service';
import { ServicoRegrasAgenda } from './agenda-regras.service';
import { ControladorAgenda } from './agenda.controller';

@Module({
  imports: [ModuloPacotes],
  controllers: [ControladorAgenda, ControladorCatalogoAgenda],
  providers: [
    ServicoAtendimentosAgenda,
    ServicoRecorrenciasAgenda,
    ServicoFrequenciaAgenda,
    ServicoRegrasAgenda,
    ServicoConflitosAgenda,
  ],
  exports: [ServicoAtendimentosAgenda, ServicoRecorrenciasAgenda, ServicoFrequenciaAgenda],
})
export class ModuloAgenda {}
