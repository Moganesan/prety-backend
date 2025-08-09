import { InputType, Field, PartialType } from '@nestjs/graphql';
import { IsString, IsOptional, IsArray, IsBoolean } from 'class-validator';
import { CreateTemplateInput } from './create-template.input';

@InputType()
export class UpdateTemplateInput extends PartialType(CreateTemplateInput) {
  @Field({ nullable: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
