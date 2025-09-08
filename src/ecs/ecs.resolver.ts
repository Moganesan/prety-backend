import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { ECSService } from './ecs.service';
import { SsmExecSession } from './entities';

export class ECSResolver {
  constructor(private readonly ecsService: ECSService) {}

  @Query(() => SsmExecSession)
  async createEcsExecSession(
    @Args('projectId') projectId: string,
    @Args('containerName', { nullable: true }) containerName?: string,
  ): Promise<SsmExecSession> {
    const session = await this.ecsService.createExecSession(projectId, containerName || 'vite-react-ts');
    return {
      streamUrl: session.streamUrl,
      tokenValue: session.tokenValue,
      sessionId: session.sessionId,
      clusterName: session.clusterName,
      taskArn: session.taskArn,
      containerName: session.containerName,
    };
  }
}
