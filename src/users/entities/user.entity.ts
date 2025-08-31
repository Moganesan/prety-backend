import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class User {
  @Field()
  id: string;

  @Field()
  email: string;

  @Field()
  fullname: string;

  @Field({ nullable: true })
  bio?: string;

  @Field({ nullable: true })
  profile?: string;

  @Field()
  creditBalance: number;

  @Field()
  isEmailVerified: boolean;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;
}
