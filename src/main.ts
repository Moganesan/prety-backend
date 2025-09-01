import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { raw as expressRaw } from 'express';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const configService = app.get(ConfigService);

  app.use(cookieParser(configService.get('cookie.secret')));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // Raw body for Razorpay webhook signature verification
  app.use('/payments/webhook', expressRaw({ type: '*/*' }));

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
