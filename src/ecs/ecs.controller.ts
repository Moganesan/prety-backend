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
  async containerReadyWebhook(@Body() webhookData: ContainerReadyWebhookDto): Promise<{ success: boolean; dnsCreated: boolean; sslCreated: boolean; message: string }> {
    try {
      const result = await this.ecsService.handleContainerReady(webhookData);
      
      // Only return success if DNS record was created successfully
      if (result.success && result.dnsCreated) {
        console.log('✅ Webhook processed successfully with DNS record created');
        return result;
      } else if (result.success && !result.dnsCreated) {
        console.log('⚠️ Webhook processed but DNS record creation failed');
        return {
          success: false,
          dnsCreated: false,
          sslCreated: false,
          message: 'Project updated but DNS record creation failed - retry required'
        };
      } else {
        console.log('❌ Webhook processing failed');
        return result;
      }
    } catch (error) {
      console.error('Error handling container ready webhook:', error);
      return {
        success: false,
        dnsCreated: false,
        sslCreated: false,
        message: `Webhook processing failed: ${error.message}`
      };
    }
  }
}
