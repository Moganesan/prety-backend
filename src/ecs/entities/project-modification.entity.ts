import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class ProjectModification {
  @Field()
  id: string;

  @Field()
  projectId: string;

  @Field()
  modificationPrompt: string;

  @Field()
  status: string;

  @Field()
  timestamp: Date;

  @Field({ nullable: true })
  completedAt?: Date;

  @Field({ nullable: true })
  errorMessage?: string;

  @Field({ nullable: true })
  changesSummary?: string;
}
