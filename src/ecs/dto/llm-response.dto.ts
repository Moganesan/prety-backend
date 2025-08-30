import { AIResponseType } from "@prisma/client";
import { IsDefined, IsEnum, IsNumber, IsOptional, IsString } from "class-validator";

export class LLMResponseDto {
  @IsString()
  @IsDefined()
  projectId: string;

  @IsString()
  @IsDefined()
  userId: string;

  @IsString()
  @IsDefined()
  stopReason: string;

  // Accepts string or object, only enforce presence
  @IsDefined()
  response: any;

  @IsString()
  @IsDefined()
  model: string;

  @IsNumber()
  @IsOptional()
  inputTokens?: number;

  @IsNumber()
  @IsOptional()
  outputTokens?: number;

  @IsNumber()
  @IsOptional()
  cost?: number;

  @IsEnum(AIResponseType)
  @IsDefined()
  responseType: AIResponseType;
}
