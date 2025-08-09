import { Module } from '@nestjs/common';
import { ECSService } from './ecs.service';
import { ECSResolver } from './ecs.resolver';
import { PrismaModule } from '../prisma/prisma.module';
import { TemplatesModule } from '../templates/templates.module';

@Module({
  imports: [PrismaModule, TemplatesModule],
  providers: [ECSService, ECSResolver],
  exports: [ECSService],
})
export class ECSModule {} 