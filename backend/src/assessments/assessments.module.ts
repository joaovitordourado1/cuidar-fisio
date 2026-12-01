import { Module } from '@nestjs/common';
import { AssessmentsController, EvolutionsController } from './assessments.controller';
import { AssessmentsService } from './assessments.service';

@Module({ controllers: [AssessmentsController, EvolutionsController], providers: [AssessmentsService] })
export class AssessmentsModule {}
