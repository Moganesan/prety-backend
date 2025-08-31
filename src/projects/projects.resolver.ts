import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { CreditBalanceGuard } from '../auth/guards/credit-balance.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserContext } from '../auth/types/user-context.type';
import { ProjectsService } from './projects.service';
import { CreateProjectInput } from './dto/create-project.input';
import { ModifyProjectInput } from './dto/modify-project.input';
import { UpdateProjectInput } from './dto/update-project.input';
import { CreateProjectResult, ModifyProjectResult, Project } from './entities/project.entity';
import { PaginatedProjects } from './entities/project.entity';
import { PaginationInput } from './dto/pagination.input';
import { ProjectDeploymentStatus } from '../ecs/entities/ecs-container.entity';
import { ProjectModification } from '../ecs/entities/project-modification.entity';
import { AIGeneration } from '../ecs/entities/ai-generation.entity';

@Resolver(() => Project)
export class ProjectsResolver {
  constructor(private readonly projectsService: ProjectsService) { }

  @Mutation(() => CreateProjectResult)
  @UseGuards(AuthGuard, CreditBalanceGuard)
  async createProject(
    @Args('data') data: CreateProjectInput,
    @CurrentUser() user: UserContext,
  ): Promise<CreateProjectResult> {
    return this.projectsService.createProject(user.id, data);
  }

  @Mutation(() => ModifyProjectResult)
  @UseGuards(AuthGuard, CreditBalanceGuard)
  async modifyProject(
    @Args('projectId') projectId: string,
    @Args('data') data: ModifyProjectInput,
    @CurrentUser() user: UserContext,
  ): Promise<ModifyProjectResult> {
    return this.projectsService.modifyProject(user.id, projectId, data);
  }

  @Mutation(() => Project)
  @UseGuards(AuthGuard)
  async updateProject(
    @Args('projectId') projectId: string,
    @Args('data') data: UpdateProjectInput,
    @CurrentUser() user: UserContext,
  ): Promise<Project> {
    return this.projectsService.updateProject(user.id, projectId, data);
  }

  @Query(() => Project, { nullable: true })
  @UseGuards(AuthGuard)
  async getProject(
    @Args('projectId') projectId: string,
    @CurrentUser() user: UserContext,
  ): Promise<Project | null> {
    return this.projectsService.getProject(user.id, projectId);
  }

  @Query(() => [Project])
  @UseGuards(AuthGuard)
  async getMyProjects(@CurrentUser() user: UserContext): Promise<Project[]> {
    return this.projectsService.getUserProjects(user.id);
  }

  @Query(() => PaginatedProjects)
  @UseGuards(AuthGuard)
  async getMyProjectsPaginated(
    @Args('pagination', { nullable: true }) pagination: PaginationInput,
    @CurrentUser() user: UserContext,
  ): Promise<PaginatedProjects> {
    const { take = 10, skip = 0 } = pagination || {};
    return this.projectsService.getUserProjectsPaginated(user.id, take, skip);
  }

  @Mutation(() => Boolean)
  @UseGuards(AuthGuard)
  async deleteProject(
    @Args('projectId') projectId: string,
    @CurrentUser() user: UserContext,
  ): Promise<boolean> {
    return this.projectsService.deleteProject(user.id, projectId);
  }

  @Query(() => ProjectDeploymentStatus, { nullable: true })
  @UseGuards(AuthGuard)
  async getProjectStatus(
    @Args('projectId') projectId: string,
    @CurrentUser() user: UserContext,
  ) {
    return this.projectsService.getProjectStatus(user.id, projectId);
  }

  @Mutation(() => ProjectDeploymentStatus)
  @UseGuards(AuthGuard)
  async restartProject(
    @Args('projectId') projectId: string,
    @CurrentUser() user: UserContext,
  ) {
    return this.projectsService.restartProject(user.id, projectId);
  }

  @Query(() => [ProjectModification])
  @UseGuards(AuthGuard)
  async getProjectModificationHistory(
    @Args('projectId') projectId: string,
    @CurrentUser() user: UserContext,
  ): Promise<ProjectModification[]> {
    return this.projectsService.getModificationHistory(user.id, projectId);
  }

  @Query(() => [AIGeneration])
  @UseGuards(AuthGuard)
  async getProjectAIGenerations(
    @Args('projectId') projectId: string,
    @CurrentUser() user: UserContext,
  ): Promise<AIGeneration[]> {
    return this.projectsService.getProjectAIGenerations(user.id, projectId);
  }
}
