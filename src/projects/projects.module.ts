import { Module } from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { ProjectsResolver } from './projects.resolver';
import { PrismaModule } from '../prisma/prisma.module';
import { ECSModule } from '../ecs/ecs.module';
import { UsersModule } from '../users/users.module';
import { CreditBalanceGuard } from '../auth/guards/credit-balance.guard';
import { SubscriptionGuard } from '@/auth/guards/subscription.guard';
import { SubscriptionsModule } from '@/subscriptions/subscriptions.module';

@Module({
  imports: [PrismaModule, ECSModule, UsersModule, SubscriptionsModule],
  providers: [ProjectsService, ProjectsResolver, CreditBalanceGuard, SubscriptionGuard],
  exports: [ProjectsService],
})
export class ProjectsModule { }
