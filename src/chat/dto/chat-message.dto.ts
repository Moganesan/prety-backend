import { AIResponseType } from '@prisma/client';

export class ChatMessageDto {
  id: string;
  type: 'user' | 'ai';
  content: string;
  timestamp: Date;
  projectId?: string;
  userId: string;
  
  // AI-specific fields
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  cost?: number;
  responseType?: AIResponseType;
}
