import { Controller, Get, HttpCode, HttpStatus, Param } from '@nestjs/common';
import { IDEService } from './ide.service';

@Controller('api/ide')
export class IDEController {
  constructor(private readonly ideService: IDEService) {}

  @Get('status/:projectId')
  async getContainerStatus(@Param('projectId') projectId: string) {
    try {
      const status = await this.ideService.getContainerStatus(projectId);
      return { success: true, status };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  @Get('websocket-url/:projectId')
  async getWebSocketUrl(@Param('projectId') projectId: string) {
    try {
      const project = await this.ideService.getContainerStatus(projectId);
      if (!project.publicUrl) {
        throw new Error('Container not found or not running');
      }
      
      // Convert HTTP URL to WebSocket URL
      const wsUrl = project.publicUrl.replace('http://', 'ws://').replace(':80', ':8080');
      
      return { 
        success: true, 
        wsUrl,
        projectId 
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}
