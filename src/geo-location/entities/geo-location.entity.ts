import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class GeoLocation {
  @Field(() => String, { nullable: true })
  ip?: string;

  @Field(() => String, { nullable: true })
  country?: string;
}
