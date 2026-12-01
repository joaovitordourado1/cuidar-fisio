import 'reflect-metadata';
import 'dotenv/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  const configuredOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: configuredOrigins.length === 1 ? configuredOrigins[0] : configuredOrigins,
  });
  if (process.env.NODE_ENV !== 'production') {
    const configuration = new DocumentBuilder()
      .setTitle('Cuidar Fisio')
      .setDescription('Execute o login e cole o accessToken em Authorize para testar as rotas privadas.')
      .setVersion('1')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, configuration), {
      jsonDocumentUrl: 'api/docs-json',
      swaggerOptions: { validatorUrl: null },
    });
  }
  await app.listen(Number(process.env.PORT || 3333), process.env.HOST || '127.0.0.1');
}
void bootstrap();
