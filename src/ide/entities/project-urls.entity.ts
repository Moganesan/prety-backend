import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class ProjectUrls {
  @Field()
  production: string;

  @Field()
  development: string;

  @Field()
  api: string;
}
