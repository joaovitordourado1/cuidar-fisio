import { Module } from '@nestjs/common';
import { ControladorPacientes } from './patients.controller';
import { ServicoPacientes } from './patients.service';

@Module({ controllers: [ControladorPacientes], providers: [ServicoPacientes] })
export class ModuloPacientes {}
