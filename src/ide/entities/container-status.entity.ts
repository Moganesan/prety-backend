import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType()
export class IDEContainerStatus {
  @Field()
  projectId: string;

  @Field()
  status: string;

  @Field({ nullable: true })
  publicUrl?: string;

  @Field({ nullable: true })
  taskArn?: string;

  @Field({ nullable: true })
  serviceName?: string;

  @Field({ nullable: true })
  clusterName?: string;

  @Field()
  createdAt: Date;

  @Field()
  updatedAt: Date;
}
