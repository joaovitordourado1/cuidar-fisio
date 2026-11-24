import 'reflect-metadata';
import 'dotenv/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NestFactory } from '@nestjs/core';
import { ModuloAplicacao } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(ModuloAplicacao);
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000' });
  if (process.env.NODE_ENV !== 'production') {
    const configuracao = new DocumentBuilder()
      .setTitle('Cuidar Fisio')
      .setDescription('Execute o login e cole o accessToken em Authorize para testar as rotas privadas.')
      .setVersion('1')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, configuracao), {
      jsonDocumentUrl: 'api/docs-json',
      swaggerOptions: { validatorUrl: null },
    });
  }
  await app.listen(Number(process.env.PORT || 3333), '127.0.0.1');
}
void bootstrap();
