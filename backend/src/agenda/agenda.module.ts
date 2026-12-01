import { Module } from '@nestjs/common';
import { PackagesModule } from '../packages/packages.module';
import { AgendaAppointmentsService } from './agenda-appointments.service';
import { AgendaCatalogController } from './agenda-catalog.controller';
import { AgendaConflictsService } from './agenda-conflicts.service';
import { AgendaAttendanceService } from './agenda-attendance.service';
import { AgendaRecurrenceService } from './agenda-recurrence.service';
import { AgendaRulesService } from './agenda-rules.service';
import { AgendaController } from './agenda.controller';

@Module({
  imports: [PackagesModule],
  controllers: [AgendaController, AgendaCatalogController],
  providers: [
    AgendaAppointmentsService,
    AgendaRecurrenceService,
    AgendaAttendanceService,
    AgendaRulesService,
    AgendaConflictsService,
  ],
  exports: [AgendaAppointmentsService, AgendaRecurrenceService, AgendaAttendanceService],
})
export class AgendaModule {}
