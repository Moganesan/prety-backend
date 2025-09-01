import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ECSService } from './ecs.service';
import { LLMResponseDto } from './dto/llm-response.dto';

interface ContainerReadyWebhookDto {
  projectId: string;
  userId: string;
  publicIp?: string | null;
  publicUrl?: string | null;
  status: string;
  timestamp: string;
}

@Controller('api/ecs')
export class ECSController {
  constructor(private readonly ecsService: ECSService) { }

  @Post('container-ready')
  @HttpCode(HttpStatus.OK)
  async containerReadyWebhook(
    @Body() webhookData: ContainerReadyWebhookDto,
  ): Promise<{
    success: boolean;
    dnsCreated: boolean;
    sslCreated: boolean;
    message: string;
  }> {
    const result = await this.ecsService.handleContainerReady(webhookData);
    return result;
  }

  @Post('llm-response')
  @HttpCode(HttpStatus.OK)
  async handleLLMResponse(
    @Body() llmResponseData: LLMResponseDto,
  ): Promise<{
    success: boolean;
    aiGenerationId: string;
    message: string;
  }> {
    console.log('🤖 Received LLM response:', llmResponseData);
    const result = await this.ecsService.handleLLMResponse(llmResponseData);
    return result;
  }

  @Post('take-screenshot')
  @HttpCode(HttpStatus.OK)
  async takeScreenshot(
    @Body() screenshotData: { projectId: string; userId: string; url: string },
  ): Promise<{ success: boolean; screenshotUrl?: string; message: string; }> {
    console.log('📸 Taking screenshot for project:', screenshotData.projectId);
    // const result = await this.ecsService.takeProjectScreenshot(screenshotData);
    return { success: true, screenshotUrl: 'https://via.placeholder.com/150', message: 'Screenshot taken successfully' };
  }
}
