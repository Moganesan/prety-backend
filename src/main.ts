import express, { Application } from 'express';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { ConfigService } from '@nestjs/config';

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

const server: Application = express(); // Create an Express server instance

async function bootstrap() {
  const app = await NestFactory.create(AppModule, new ExpressAdapter(server));

  const configService = app.get(ConfigService);

  app.use(cookieParser(configService.get('cookie.secret')));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // Simple request logging middleware
  app.use((req, res, next) => {
    const start = Date.now();
    console.log(`📥 ${req.method} ${req.url} - ${req.headers['user-agent']?.substring(0, 50) || 'Unknown'}`);
    
    res.on('finish', () => {
      const duration = Date.now() - start;
      console.log(`📤 ${req.method} ${req.url} - ${res.statusCode} - ${duration}ms`);
    });
    
    next();
  });

  app.enableCors({
    credentials: true,
    origin: [
      'http://localhost:3000',
      'http://localhost:3000/',
      configService.get('frontend.url'),
    ].filter(Boolean), // Remove any undefined values
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });

  const port = configService.get('port');

  await app.listen(port);
  Logger.log(`🚀 Application is running on: http://localhost:${port}/`);
}
bootstrap();
