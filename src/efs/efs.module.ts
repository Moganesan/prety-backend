import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { EFSBackupService } from './efs-backup.service';

@Module({
  imports: [ConfigModule, PrismaModule],
  providers: [EFSBackupService],
  exports: [EFSBackupService],
})
export class EFSModule {}
