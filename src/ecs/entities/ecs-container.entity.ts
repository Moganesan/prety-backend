import { ObjectType, Field, Int } from '@nestjs/graphql';
import { ProjectStatus } from '@prisma/client';
@ObjectType()
export class ECSContainerResult {
  @Field()
  taskArn: string;

  @Field()
  clusterName: string;

  @Field()
  status: ProjectStatus;

  @Field({ nullable: true })
  publicUrl?: string;

  @Field({ nullable: true })
  logs?: string;

  @Field({ nullable: true })
  serviceName?: string;
}

@ObjectType()
export class ProjectDeploymentStatus {
  @Field()
  projectId: string;

  @Field()
  taskArn: string;

  @Field()
  status: string;

  @Field({ nullable: true })
  publicUrl?: string;

  @Field({ nullable: true })
  logs?: string;

  @Field()
  lastUpdated: Date;
}

@ObjectType()
export class ECSContainerConfig {
  @Field()
  projectId: string;

  @Field()
  userId: string;

  @Field()
  templateName: string;

  @Field()
  prompt: string;

  @Field(() => Int, { nullable: true })
  port?: number;

  @Field({ nullable: true })
  memory?: string;

  @Field({ nullable: true })
  cpu?: string;
}
