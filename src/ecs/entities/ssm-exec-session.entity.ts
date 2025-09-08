import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class SsmExecSession {
  @Field()
  streamUrl: string;

  @Field()
  tokenValue: string;

  @Field()
  sessionId: string;

  @Field({ nullable: true })
  clusterName?: string;

  @Field({ nullable: true })
  taskArn?: string;

  @Field({ nullable: true })
  containerName?: string;
}


