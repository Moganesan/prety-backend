import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class IDEService {
  private readonly logger = new Logger(IDEService.name);

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {}

  async readFile(projectId: string, filePath: string): Promise<string> {
    try {
      const result = await this.sendWebSocketMessage(projectId, {
        type: 'readFile',
        payload: { filePath, projectId }
      });
      
      return result.payload.content;
    } catch (error) {
      this.logger.error(`Failed to read file ${filePath}:`, error);
      throw new Error(`Failed to read file: ${error.message}`);
    }
  }

  async writeFile(projectId: string, filePath: string, content: string): Promise<void> {
    try {
      await this.sendWebSocketMessage(projectId, {
        type: 'writeFile',
        payload: { filePath, content, projectId }
      });
    } catch (error) {
      this.logger.error(`Failed to write file ${filePath}:`, error);
      throw new Error(`Failed to write file: ${error.message}`);
    }
  }

  async listFiles(projectId: string, directory: string = ''): Promise<any[]> {
    try {
      const result = await this.sendWebSocketMessage(projectId, {
        type: 'listFiles',
        payload: { directory, projectId }
      });
      
      return result.payload.files;
    } catch (error) {
      this.logger.error(`Failed to list files in ${directory}:`, error);
      throw new Error(`Failed to list files: ${error.message}`);
    }
  }

  async createFile(projectId: string, filePath: string, isDirectory: boolean = false): Promise<void> {
    try {
      await this.sendWebSocketMessage(projectId, {
        type: 'createFile',
        payload: { filePath, projectId, isDirectory }
      });
    } catch (error) {
      this.logger.error(`Failed to create ${isDirectory ? 'directory' : 'file'} ${filePath}:`, error);
      throw new Error(`Failed to create ${isDirectory ? 'directory' : 'file'}: ${error.message}`);
    }
  }

  async deleteFile(projectId: string, filePath: string): Promise<void> {
    try {
      await this.sendWebSocketMessage(projectId, {
        type: 'deleteFile',
        payload: { filePath, projectId }
      });
    } catch (error) {
      this.logger.error(`Failed to delete file ${filePath}:`, error);
      throw new Error(`Failed to delete file: ${error.message}`);
    }
  }

  async runCommand(projectId: string, command: string, cwd?: string): Promise<{ stdout: string; stderr: string }> {
    try {
      const result = await this.sendWebSocketMessage(projectId, {
        type: 'runCommand',
        payload: { command, projectId, cwd }
      });
      
      return {
        stdout: result.payload.stdout || '',
        stderr: result.payload.stderr || '',
      };
    } catch (error) {
      this.logger.error(`Failed to run command: ${command}`, error);
      throw new Error(`Command failed: ${error.message}`);
    }
  }

  async buildProject(projectId: string): Promise<{ stdout: string; stderr: string }> {
    try {
      const result = await this.sendWebSocketMessage(projectId, {
        type: 'buildProject',
        payload: { projectId }
      });
      
      return {
        stdout: result.payload.stdout || '',
        stderr: result.payload.stderr || '',
      };
    } catch (error) {
      this.logger.error(`Failed to build project:`, error);
      throw new Error(`Build failed: ${error.message}`);
    }
  }

  async startDevServer(projectId: string): Promise<void> {
    try {
      await this.sendWebSocketMessage(projectId, {
        type: 'startDevServer',
        payload: { projectId }
      });
    } catch (error) {
      this.logger.error(`Failed to start dev server:`, error);
      throw new Error(`Failed to start dev server: ${error.message}`);
    }
  }

  async getContainerStatus(projectId: string): Promise<any> {
    try {
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { 
          taskArn: true, 
          deploymentStatus: true, 
          publicUrl: true,
          clusterName: true 
        },
      });

      if (!project?.taskArn) {
        throw new Error('Container not found for this project');
      }

      return {
        projectId,
        taskArn: project.taskArn,
        status: project.deploymentStatus,
        publicUrl: project.publicUrl,
        clusterName: project.clusterName,
      };
    } catch (error) {
      this.logger.error(`Failed to get container status for project ${projectId}:`, error);
      throw new Error(`Failed to get container status: ${error.message}`);
    }
  }

  private async sendWebSocketMessage(projectId: string, message: any): Promise<any> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { publicUrl: true },
    });

    if (!project?.publicUrl) {
      throw new Error('Container not found');
    }

    // Convert public URL to WebSocket URL (port 8080)
    const wsUrl = project.publicUrl.replace('http://', 'ws://').replace(':80', ':8080');
    
    return new Promise((resolve, reject) => {
      // For now, we'll use HTTP as a fallback since WebSocket client requires additional setup
      // In production, you'd want to use a proper WebSocket client library
      const httpUrl = project.publicUrl.replace(':80', ':8080');
      
      // This is a simplified approach - in reality you'd use WebSocket
      reject(new Error('WebSocket implementation requires WebSocket client library'));
    });
  }
}
