import { Resolver } from '@nestjs/graphql';
import { ECSService } from './ecs.service';

@Resolver()
export class ECSResolver {
  constructor(private readonly ecsService: ECSService) {}

  // This resolver is now internal only - no user-facing APIs
  // All project management is handled by the ProjectsResolver
} 