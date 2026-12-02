import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { AccessModule } from './access/access.module';
import { AgendaModule } from './agenda/agenda.module';
import { FinanceController } from './finance/finance.controller';
import { FinanceService } from './finance/finance.service';
import { PatientsModule } from './patients/patients.module';
import { AssessmentsModule } from './assessments/assessments.module';
import { PackagesModule } from './packages/packages.module';
import { OperationalReportsModule } from './reports/reports.module';

@Module({ imports: [PrismaModule, AccessModule, PatientsModule, AssessmentsModule, PackagesModule, AgendaModule, OperationalReportsModule], controllers: [HealthController, FinanceController], providers: [FinanceService] })
export class AppModule {}
