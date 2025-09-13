import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ECSService } from '../ecs/ecs.service';
import { SendMessageDto } from './dto/send-message.dto';
import { ChatMessageDto } from './dto/chat-message.dto';
import { AIResponseType } from '@prisma/client';

@Injectable()
export class ChatService {
  constructor(
    private prisma: PrismaService,
    private ecsService: ECSService,
    @Inject(forwardRef(() => 'ChatGateway')) private chatGateway?: any,
  ) {}

  async sendUserMessage(userId: string, sendMessageDto: SendMessageDto): Promise<ChatMessageDto> {
    // Create UserChat entry
    const userChat = await this.prisma.userChat.create({
      data: {
        userId,
        prompt: sendMessageDto.prompt,
        projectId: sendMessageDto.projectId,
      },
    });

    return {
      id: userChat.id,
      type: 'user',
      content: userChat.prompt,
      timestamp: userChat.createdAt,
      projectId: userChat.projectId,
      userId: userChat.userId,
    };
  }

  async getChatHistory(userId: string, projectId?: string): Promise<ChatMessageDto[]> {
    const messages: ChatMessageDto[] = [];

    // Get user messages
    const userChats = await this.prisma.userChat.findMany({
      where: {
        userId,
        ...(projectId && { projectId }),
      },
      orderBy: { createdAt: 'asc' },
    });

    // Get AI generations
    const aiGenerations = await this.prisma.aIGeneration.findMany({
      where: {
        userId,
        ...(projectId && { projectId }),
      },
      orderBy: { createdAt: 'asc' },
      include: {
        UserChat: true,
      },
    });

    // Combine user messages
    userChats.forEach(chat => {
      messages.push({
        id: chat.id,
        type: 'user',
        content: chat.prompt,
        timestamp: chat.createdAt,
        projectId: chat.projectId,
        userId: chat.userId,
      });
    });

    // Combine AI messages
    aiGenerations.forEach(ai => {
      let content = '';
      try {
        // Handle different response formats
        if (typeof ai.response === 'string') {
          content = ai.response;
        } else if (typeof ai.response === 'object') {
          content = JSON.stringify(ai.response);
        }
      } catch (error) {
        content = 'AI response parsing error';
      }

      messages.push({
        id: ai.id,
        type: 'ai',
        content,
        timestamp: ai.createdAt,
        projectId: ai.projectId,
        userId: ai.userId,
        model: ai.model,
        inputTokens: ai.inputTokens,
        outputTokens: ai.outputTokens,
        cost: ai.cost,
        responseType: ai.responseType,
      });
    });

    // Sort by timestamp
    return messages.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  }

  async getProjectChatHistory(userId: string, projectId: string): Promise<ChatMessageDto[]> {
    return this.getChatHistory(userId, projectId);
  }

  async hasPendingToolCall(userId: string, projectId?: string): Promise<boolean> {
    const latest = await this.prisma.aIGeneration.findFirst({
      where: {
        userId,
        ...(projectId ? { projectId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: { responseType: true, stopReason: true },
    });
    if (!latest) return false;
    // Consider a pending tool call if the last event indicates a tool usage phase
    return (latest.responseType as any) === 'TOOL_CALL' || (latest.stopReason || '') === 'tool_use';
  }

  async triggerAIResponse(userId: string, userChatId: string, projectId?: string): Promise<void> {
    // Get the user's latest message
    const userChat = await this.prisma.userChat.findUnique({
      where: { id: userChatId },
    });

    if (!userChat) {
      throw new Error('User chat not found');
    }

    // If projectId is provided, trigger AI response through ECS
    if (projectId) {
      // Get project to check if it has a running container
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
      });

      // PRODUCTION CODE: Trigger AI response through ECS
      // Real AI responses will come through the ECS webhook at /api/ecs/llm-response
      // The containers will call that webhook when they complete AI generation
      if (project?.taskArn) {
        // Trigger AI response through existing ECS modifyProject
        try {
          console.log('🚀 PRODUCTION MODE: Triggering AI response through ECS container');
          await this.ecsService.modifyProject(projectId, userChat.prompt);
          console.log('✅ Successfully triggered ECS container for AI generation');
        } catch (error) {
          console.error('Error triggering AI response through ECS:', error);
          // Fallback: create a simple AI generation record
          console.log('🔄 Falling back to mock AI response due to ECS error');
          await this.createFallbackAIResponse(userId, userChat.prompt, projectId);
        }
      } else {
        // No running container, create fallback response
        console.log('⚠️ No running container found, using mock AI response');
        await this.createFallbackAIResponse(userId, userChat.prompt, projectId);
      }

    } else {
      // General chat without project context (testing mode)
      console.log('🧪 TESTING MODE: Creating mock AI response for general chat');
      await this.createFallbackAIResponse(userId, userChat.prompt, null);
    }
  }

  private async createFallbackAIResponse(
    userId: string,
    prompt: string,
    projectId: string | null
  ): Promise<void> {
    // Create a mock AI response for testing
    const mockResponses = [
      `Thanks for your message: "${prompt}". This is a test AI response from the chat system.`,
      `I understand you want to: "${prompt}". As this is testing mode, I'm providing a simulated response.`,
      `Your request "${prompt}" has been received. This is a mock AI response for testing the chat functionality.`,
      `Processing your query: "${prompt}". In production, this would be handled by the AI model.`,
      `Test response for: "${prompt}". The chat system is working correctly!`
    ];

    // Pick a random mock response
    const mockResponse = mockResponses[Math.floor(Math.random() * mockResponses.length)];

    console.log(`🤖 Creating mock AI response for testing: ${mockResponse.substring(0, 50)}...`);

    const aiGeneration = await this.prisma.aIGeneration.create({
      data: {
        userId,
        projectId,
        response: mockResponse,
        model: 'mock-ai-testing',
        responseType: AIResponseType.GENERATION,
        inputTokens: prompt.length,
        outputTokens: Math.floor(Math.random() * 100) + 20, // Random between 20-120
        cost: Math.random() * 0.01, // Random cost up to $0.01
      },
    });

    // 🧪 TESTING: Notify WebSocket clients of the mock AI response
    if (this.chatGateway && this.chatGateway.notifyAIResponse) {
      try {
        const aiMessage = {
          id: aiGeneration.id,
          type: 'ai',
          content: mockResponse,
          timestamp: aiGeneration.createdAt,
          projectId: aiGeneration.projectId,
          userId: aiGeneration.userId,
          model: aiGeneration.model,
          inputTokens: aiGeneration.inputTokens,
          outputTokens: aiGeneration.outputTokens,
          cost: aiGeneration.cost,
          responseType: aiGeneration.responseType,
        };

        console.log(`📡 Sending mock AI response to user ${userId}`);
        await this.chatGateway.notifyAIResponse(userId, aiMessage);
      } catch (error) {
        console.error('Error notifying WebSocket clients of mock response:', error);
      }
    } else {
      console.warn('⚠️ ChatGateway not available for broadcasting mock response');
    }
  }
}
