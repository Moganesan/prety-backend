import { InputType, Field } from '@nestjs/graphql';

@InputType()
export class WriteFileInput {
  @Field()
  projectId: string;

  @Field()
  filePath: string;

  @Field()
  content: string;
}
