import { Module } from '@nestjs/common';
import { ControladorSaude } from './health/health.controller';
import { ModuloPrisma } from './prisma/prisma.module';
import { ModuloAcesso } from './access/access.module';
import { ModuloAgenda } from './agenda/agenda.module';
import { ControladorFinanceiro } from './finance/finance.controller';
import { ModuloPacientes } from './patients/patients.module';
import { ModuloAvaliacoes } from './assessments/assessments.module';
import { ModuloPacotes } from './pacotes/pacotes.module';
import { ModuloRelatoriosOperacionais } from './relatorios/relatorios.module';

@Module({ imports: [ModuloPrisma, ModuloAcesso, ModuloPacientes, ModuloAvaliacoes, ModuloPacotes, ModuloAgenda, ModuloRelatoriosOperacionais], controllers: [ControladorSaude, ControladorFinanceiro] })
export class ModuloAplicacao {}
