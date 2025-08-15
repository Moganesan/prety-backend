import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class CommandResult {
  @Field()
  stdout: string;

  @Field()
  stderr: string;

  @Field()
  success: boolean;
}
