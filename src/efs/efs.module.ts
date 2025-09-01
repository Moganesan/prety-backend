import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { EFSBackupService } from './efs-backup.service';
import { ECSModule } from '../ecs/ecs.module';

@Module({
  imports: [PrismaModule, ECSModule],
  providers: [EFSBackupService],
  exports: [EFSBackupService],
})
export class EFSModule { }
