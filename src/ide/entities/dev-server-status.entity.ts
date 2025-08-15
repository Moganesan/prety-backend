import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class DevServerStatus {
  @Field()
  isRunning: boolean;

  @Field({ nullable: true })
  port?: number;

  @Field({ nullable: true })
  url?: string;

  @Field({ nullable: true })
  pid?: number;
}
