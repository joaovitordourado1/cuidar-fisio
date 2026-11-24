import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ModuloAplicacao } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(ModuloAplicacao);
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000' });
  await app.listen(Number(process.env.PORT || 3333), '127.0.0.1');
}
void bootstrap();
