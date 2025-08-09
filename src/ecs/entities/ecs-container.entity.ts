import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class ECSContainerResult {
  @Field()
  taskArn: string;

  @Field()
  clusterName: string;

  @Field()
  status: string;

  @Field({ nullable: true })
  publicUrl?: string;

  @Field({ nullable: true })
  logs?: string;
}

@ObjectType()
export class ContainerStatus {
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

  @Field({ nullable: true })
  modificationPrompt?: string;

  @Field(() => Int, { nullable: true })
  port?: number;

  @Field({ nullable: true })
  memory?: string;

  @Field({ nullable: true })
  cpu?: string;
}
