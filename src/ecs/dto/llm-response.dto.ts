import { AIResponseType } from "@prisma/client";

export class LLMResponseDto {
  projectId: string;
  userId: string;
  response: any;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  cost?: number;
  responseType: AIResponseType;
}
