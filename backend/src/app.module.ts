import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { AccessModule } from './access/access.module';
import { FinanceController } from './finance/finance.controller';

@Module({ imports: [PrismaModule, AccessModule], controllers: [HealthController, FinanceController] })
export class AppModule {}
