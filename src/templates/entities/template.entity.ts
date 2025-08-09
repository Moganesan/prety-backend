import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class Template {
  @Field()
  id: string;

  @Field()
  name: string;

  @Field()
  displayName: string;

  @Field({ nullable: true })
  description?: string;

  @Field()
  s3Bucket: string;

  @Field()
  s3Key: string;

  @Field({ nullable: true })
  category?: string;

  @Field(() => [String])
  tags: string[];

  @Field()
  isActive: boolean;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;
}
