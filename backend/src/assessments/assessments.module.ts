import { Module } from '@nestjs/common';
import { ControladorAvaliacoes } from './assessments.controller';
import { ServicoAvaliacoes } from './assessments.service';

@Module({ controllers: [ControladorAvaliacoes], providers: [ServicoAvaliacoes] })
export class ModuloAvaliacoes {}
