import { Module } from '@nestjs/common';
import { ControladorAvaliacoes, ControladorEvolucoes } from './assessments.controller';
import { ServicoAvaliacoes } from './assessments.service';

@Module({ controllers: [ControladorAvaliacoes, ControladorEvolucoes], providers: [ServicoAvaliacoes] })
export class ModuloAvaliacoes {}
