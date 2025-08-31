import { Module } from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { ProjectsResolver } from './projects.resolver';
import { PrismaModule } from '../prisma/prisma.module';
import { ECSModule } from '../ecs/ecs.module';
import { UsersModule } from '../users/users.module';
import { CreditBalanceGuard } from '../auth/guards/credit-balance.guard';

@Module({
  imports: [PrismaModule, ECSModule, UsersModule],
  providers: [ProjectsService, ProjectsResolver, CreditBalanceGuard],
  exports: [ProjectsService],
})
export class ProjectsModule { }
