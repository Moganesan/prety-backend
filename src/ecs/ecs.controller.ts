import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ECSService } from './ecs.service';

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
  constructor(private readonly ecsService: ECSService) {}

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
}
