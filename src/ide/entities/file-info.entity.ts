import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class FileInfo {
  @Field()
  name: string;

  @Field()
  type: string;

  @Field({ nullable: true })
  path?: string;

  @Field({ nullable: true })
  language?: string;

  @Field(() => [FileInfo], { nullable: true })
  children?: FileInfo[];
}
