import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { ECSService } from './ecs.service';

export class ECSResolver {
  constructor(private readonly ecsService: ECSService) {}
}
