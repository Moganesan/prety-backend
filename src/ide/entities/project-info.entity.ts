import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class ProjectInfo {
  @Field()
  name: string;

  @Field()
  type: string;

  @Field({ nullable: true })
  description?: string;

  @Field()
  framework: string;

  @Field()
  version: string;

  @Field(() => [String])
  dependencies: string[];

  @Field(() => [String])
  scripts: string[];

  @Field()
  packageManager: string;

  @Field()
  nodeVersion: string;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;
}
