import { Module } from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { ProjectsResolver } from './projects.resolver';
import { PrismaModule } from '../prisma/prisma.module';
import { ECSModule } from '../ecs/ecs.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [PrismaModule, ECSModule, UsersModule],
  providers: [ProjectsService, ProjectsResolver],
  exports: [ProjectsService],
})
export class ProjectsModule {}
