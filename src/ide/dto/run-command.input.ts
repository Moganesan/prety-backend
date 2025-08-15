import { InputType, Field } from '@nestjs/graphql';

@InputType()
export class RunCommandInput {
  @Field()
  projectId: string;

  @Field()
  command: string;

  @Field({ defaultValue: '' })
  cwd?: string;
}
