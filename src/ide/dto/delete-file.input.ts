import { InputType, Field } from '@nestjs/graphql';

@InputType()
export class DeleteFileInput {
  @Field()
  projectId: string;

  @Field()
  filePath: string;
}
