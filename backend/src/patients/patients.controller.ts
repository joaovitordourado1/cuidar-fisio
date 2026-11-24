import { ApiTags, ApiBearerAuth, ApiQuery, ApiBody } from '@nestjs/swagger';
import { paciente } from '../documentacao/exemplos';
import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Perfis } from '../access/access.decorators';
import { ServicoPacientes } from './patients.service';

@Perfis(Role.ADMIN, Role.PARTNER)
@ApiTags('Pacientes')
@ApiBearerAuth()
@Controller('patients')
export class ControladorPacientes {
  constructor(private readonly pacientes: ServicoPacientes) {}

  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @Get()
  @Header('Cache-Control', 'no-store')
  listar(@Query() consulta: Record<string, unknown>) { return this.pacientes.listar(consulta); }

  @ApiBody({ schema: { type: 'object', example: { q: 'Exemplo', page: 1, limit: 20 } } })
  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  buscar(@Body() corpo: unknown) { return this.pacientes.buscar(corpo); }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  obter(@Param('id') id: string) { return this.pacientes.obter(id); }

  @Perfis(Role.ADMIN)
  @ApiBody({ description: 'Informe guardian para menores de 18 anos.', schema: { type: 'object', example: paciente } })
  @Post()
  @Header('Cache-Control', 'no-store')
  criar(@Body() corpo: unknown) { return this.pacientes.criar(corpo); }

  @ApiBody({ schema: { type: 'object', example: { phone: '(85) 99999-9998' } } })
  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  atualizar(@Param('id') id: string, @Body() corpo: unknown) { return this.pacientes.atualizar(id, corpo); }
}
