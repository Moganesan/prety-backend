import { ObjectType, Field, ID } from '@nestjs/graphql';
import { AIResponseType } from '@prisma/client';
import GraphQLJSON from 'graphql-type-json';
import { registerEnumType } from '@nestjs/graphql';

registerEnumType(AIResponseType, { name: 'AIResponseType' });

@ObjectType()
export class AIGeneration {
  @Field(() => ID)
  id: string;

  @Field()
  inputTokens?: number;

  @Field(() => GraphQLJSON)
  response: any;

  @Field()
  model: string;

  @Field(() => String, { nullable: true })
  projectId?: string;

  @Field()
  userId: string;

  @Field()
  createdAt: Date;

  @Field(() => Number, { nullable: true })
  outputTokens?: number;

  @Field(() => Number, { nullable: true })
  cost?: number;

  @Field(() => AIResponseType)
  responseType: AIResponseType;
}
