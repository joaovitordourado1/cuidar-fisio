import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { AccessModule } from './access/access.module';
import { FinanceController } from './finance/finance.controller';
import { PatientsModule } from './patients/patients.module';

@Module({ imports: [PrismaModule, AccessModule, PatientsModule], controllers: [HealthController, FinanceController] })
export class AppModule {}
