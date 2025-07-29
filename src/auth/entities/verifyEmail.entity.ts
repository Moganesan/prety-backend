import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class VerifyEmail {
  @Field()
  session: string;
}
