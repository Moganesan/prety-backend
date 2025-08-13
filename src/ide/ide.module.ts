import { Module } from '@nestjs/common';
import { IDEController } from './ide.controller';
import { IDEService } from './ide.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [IDEController],
  providers: [IDEService],
  exports: [IDEService],
})
export class IDEModule {}
