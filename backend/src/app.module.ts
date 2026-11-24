import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { AccessModule } from './access/access.module';
import { ModuloAgenda } from './agenda/agenda.module';
import { FinanceController } from './finance/finance.controller';
import { PatientsModule } from './patients/patients.module';
import { AssessmentsModule } from './assessments/assessments.module';

@Module({ imports: [PrismaModule, AccessModule, PatientsModule, AssessmentsModule, ModuloAgenda], controllers: [HealthController, FinanceController] })
export class AppModule {}
