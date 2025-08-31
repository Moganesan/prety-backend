import { ObjectType, Field, Int } from '@nestjs/graphql';

@ObjectType()
export class Project {
  @Field()
  id: string;

  @Field()
  userId: string;

  @Field({ nullable: true })
  name?: string;

  @Field({ nullable: true })
  description?: string;

  @Field()
  prompt: string;

  @Field({ nullable: true })
  template?: string;

  @Field()
  aiModel: string;

  @Field({ nullable: true })
  buildStatus?: string;

  @Field({ nullable: true })
  buildUrl?: string;

  @Field()
  isPublic: boolean;

  @Field({ nullable: true })
  tokensUsed?: number;

  @Field({ nullable: true })
  cost?: number;

  @Field({ nullable: true })
  taskArn?: string;

  @Field({ nullable: true })
  clusterName?: string;

  @Field({ nullable: true })
  deploymentStatus?: string;

  @Field({ nullable: true })
  publicUrl?: string;

  @Field({ nullable: true })
  previewUrl?: string;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;
}

@ObjectType()
export class PaginatedProjects {
  @Field(() => [Project])
  projects: Project[];

  @Field(() => Int, { nullable: true })
  nextSkip?: number;
}

@ObjectType()
export class CreateProjectResult {
  @Field()
  project: Project;

  @Field()
  taskArn: string;

  @Field()
  clusterName: string;

  @Field()
  status: string;

  @Field({ nullable: true })
  publicUrl?: string;
}

@ObjectType()
export class ModifyProjectResult {
  @Field()
  project: Project;

  @Field()
  taskArn: string;

  @Field()
  clusterName: string;

  @Field()
  status: string;

  @Field({ nullable: true })
  publicUrl?: string;
}
