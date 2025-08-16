import { InputType, Field } from '@nestjs/graphql';
import { IsNotEmpty, IsString } from 'class-validator';

@InputType()
export class WriteFileInput {
  @Field()
  @IsNotEmpty()
  @IsString()
  projectId: string;

  @Field()
  @IsNotEmpty()
  @IsString()
  filePath: string;

  @Field()
  @IsNotEmpty()
  @IsString()
  content: string;
}
