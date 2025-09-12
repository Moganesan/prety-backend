import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from '@/auth/auth.service';
import { UsersModule } from '@/users/users.module';
import { AuthResolver } from '@/auth/auth.resolver';
import { PrismaModule } from '@/prisma/prisma.module';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { GoogleStrategy } from '@/auth/strategies/google.strategy';
import { GithubStrategy } from '@/auth/strategies/github.strategy';
import { LocalStrategy } from '@/auth/strategies/local.strategy';
import { AuthController } from './auth.controller';
import * as fs from 'fs';

@Module({
  controllers: [AuthController],
  imports: [
    ConfigModule,
    PrismaModule,
    UsersModule,
    PassportModule,
    JwtModule.register({
      global: true,
      verifyOptions: {
        algorithms: ['RS256'],
      },
      privateKey: fs.readFileSync(process.cwd() + '/keys/private.key'),
      publicKey: fs.readFileSync(process.cwd() + '/keys/public.key'),
    }),
  ],
  providers: [AuthResolver, AuthService, LocalStrategy, GoogleStrategy, GithubStrategy],
})
export class AuthModule { }
