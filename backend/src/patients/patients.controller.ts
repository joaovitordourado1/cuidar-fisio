import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Perfis } from '../access/access.decorators';
import { ServicoPacientes } from './patients.service';

@Perfis(Role.ADMIN, Role.PARTNER)
@Controller('patients')
export class ControladorPacientes {
  constructor(private readonly pacientes: ServicoPacientes) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Query() consulta: Record<string, unknown>) { return this.pacientes.listar(consulta); }

  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  buscar(@Body() corpo: unknown) { return this.pacientes.buscar(corpo); }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  obter(@Param('id') id: string) { return this.pacientes.obter(id); }

  @Perfis(Role.ADMIN)
  @Post()
  @Header('Cache-Control', 'no-store')
  criar(@Body() corpo: unknown) { return this.pacientes.criar(corpo); }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  atualizar(@Param('id') id: string, @Body() corpo: unknown) { return this.pacientes.atualizar(id, corpo); }
}
