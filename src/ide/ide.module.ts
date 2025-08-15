import { Module } from '@nestjs/common';
import { IDEService } from './ide.service';
import { IDEResolver } from './ide.resolver';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersModule } from '@/users/users.module';

@Module({
  imports: [PrismaModule,UsersModule],
  providers: [IDEService, IDEResolver],
  exports: [IDEService],
})
export class IDEModule {}
