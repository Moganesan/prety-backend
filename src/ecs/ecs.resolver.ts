import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { ECSService, ECSContainerConfig, ECSContainerResult, ContainerStatus } from './ecs.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Resolver()
export class ECSResolver {
  constructor(private readonly ecsService: ECSService) {}

  @Mutation()
  async createContainer(
    @Args('projectId') projectId: string,
    @Args('templateName') templateName: string,
    @Args('prompt') prompt: string,
    @Args('port', { defaultValue: 3000 }) port: number,
    @Args('memory', { defaultValue: '1024' }) memory: string,
    @Args('cpu', { defaultValue: '512' }) cpu: string,
    @CurrentUser() user: any,
  ): Promise<ECSContainerResult> {
    const config: ECSContainerConfig = {
      projectId,
      userId: user.id,
      templateName,
      prompt,
      port,
      memory,
      cpu,
    };

    return this.ecsService.createContainer(config);
  }

  @Mutation()
  async modifyProject(
    @Args('projectId') projectId: string,
    @Args('modificationPrompt') modificationPrompt: string,
    @CurrentUser() user: any,
  ): Promise<ECSContainerResult> {
    return this.ecsService.modifyProject(projectId, modificationPrompt);
  }

  @Query()
  async getContainerStatus(
    @Args('projectId') projectId: string,
    @CurrentUser() user: any,
  ): Promise<ContainerStatus | null> {
    return this.ecsService.getContainerStatus(projectId);
  }

  @Mutation(() => Boolean)
  async stopContainer(
    @Args('projectId') projectId: string,
    @CurrentUser() user: any,
  ): Promise<boolean> {
    await this.ecsService.stopContainer(projectId);
    return true;
  }

  @Query()
  async listActiveContainers(@CurrentUser() user: any): Promise<ContainerStatus[]> {
    return this.ecsService.listActiveContainers();
  }

  @Query()
  async getModificationHistory(
    @Args('projectId') projectId: string,
    @CurrentUser() user: any,
  ): Promise<any[]> {
    return this.ecsService.getModificationHistory(projectId);
  }

  @Mutation()
  async restartContainer(
    @Args('projectId') projectId: string,
    @CurrentUser() user: any,
  ): Promise<ECSContainerResult> {
    return this.ecsService.restartContainer(projectId);
  }
} 