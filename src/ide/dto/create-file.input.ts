import { InputType, Field } from '@nestjs/graphql';

@InputType()
export class CreateFileInput {
  @Field()
  projectId: string;

  @Field()
  filePath: string;

  @Field({ defaultValue: false })
  isDirectory?: boolean;
}
