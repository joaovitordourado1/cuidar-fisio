import { Module } from '@nestjs/common';
import { AgendaCatalogController } from './agenda-catalog.controller';
import { AgendaController } from './agenda.controller';
import { AgendaService } from './agenda.service';

@Module({
  controllers: [AgendaController, AgendaCatalogController],
  providers: [AgendaService],
  exports: [AgendaService],
})
export class AgendaModule {}
