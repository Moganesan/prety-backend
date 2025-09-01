import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ECSService } from '../ecs/ecs.service';
import { ProjectStatus } from '@prisma/client';
import axios, { AxiosResponse } from 'axios';

@Injectable()
export class IDEService {
  private readonly logger = new Logger(IDEService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ecsService: ECSService,
  ) { }

  async getContainerStatus(projectId: string) {
    try {
      // First get basic project info from database
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: {
          id: true,
          deploymentStatus: true,
          publicUrl: true,
          taskArn: true,
          serviceName: true,
          clusterName: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      // Get real-time status from AWS via ECS service
      const ecsStatus = await this.ecsService.getContainerStatus(projectId);
      
      if (ecsStatus) {
        // Use real-time AWS status and update database if different
        if (ecsStatus.status !== project.deploymentStatus) {
          this.logger.log(`Status mismatch detected for project ${projectId}. DB: ${project.deploymentStatus}, AWS: ${ecsStatus.status}. Updating database.`);
          
          // Update database with real AWS status
          await this.prisma.project.update({
            where: { id: projectId },
            data: {
              deploymentStatus: ecsStatus.status as ProjectStatus,
              updatedAt: new Date(),
            },
          });
        }

        return {
          projectId: project.id,
          status: ecsStatus.status, // Use real AWS status
          publicUrl: project.publicUrl,
          taskArn: project.taskArn,
          serviceName: project.serviceName,
          clusterName: project.clusterName,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
          logs: ecsStatus.logs, // Include logs from AWS
        };
      } else {
        // Fallback to database status if AWS check fails
        this.logger.warn(`Could not get real-time status from AWS for project ${projectId}, using database status`);
        return {
          projectId: project.id,
          status: project.deploymentStatus,
          publicUrl: project.publicUrl,
          taskArn: project.taskArn,
          serviceName: project.serviceName,
          clusterName: project.clusterName,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
        };
      }
    } catch (error) {
      this.logger.error(`Failed to get container status for project ${projectId}:`, error);
      throw error;
    }
  }

  private async makeContainerRequest(projectId: string, endpoint: string, method: string = 'GET', body?: any) {
    try {
      const container = await this.getContainerStatus(projectId);
      if (!container.publicUrl) {
        throw new Error('Container not accessible');
      }

      // Use nginx proxy on port 80 with /api/ prefix
      // nginx proxies /api/* requests to the IDE API server on port 8080
      const url = `${container.publicUrl}/api${endpoint}`;

      const config = {
        method: method.toLowerCase(),
        url,
        headers: {
          'Content-Type': 'application/json',
        },
        ...(body && { data: body }),
      };

      const response: AxiosResponse = await axios(config);

      if (response.status < 200 || response.status >= 300) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      return response.data;
    } catch (error) {
      this.logger.error(`Container request failed for project ${projectId}:`, error);
      throw error;
    }
  }

  // REST API Methods
  async listFiles(projectId: string, directory: string = '', tree: boolean = false) {
    const endpoint = `/ide/files?directory=${encodeURIComponent(directory)}&tree=${tree}`;
    return this.makeContainerRequest(projectId, endpoint);
  }

  async readFile(projectId: string, filePath: string) {
    const endpoint = `/ide/files/read?filePath=${encodeURIComponent(filePath)}`;
    const result = await this.makeContainerRequest(projectId, endpoint);
    return result.content;
  }

  async writeFile(projectId: string, filePath: string, content: string) {
    const endpoint = `/ide/files/write`;
    const body = { filePath, content };
    return this.makeContainerRequest(projectId, endpoint, 'POST', body);
  }

  async createFile(projectId: string, filePath: string, isDirectory: boolean = false) {
    const endpoint = `/ide/files/create`;
    const body = { filePath, isDirectory };
    return this.makeContainerRequest(projectId, endpoint, 'POST', body);
  }

  async deleteFile(projectId: string, filePath: string) {
    const endpoint = `/ide/files/delete?filePath=${encodeURIComponent(filePath)}`;
    return this.makeContainerRequest(projectId, endpoint, 'DELETE');
  }

  async renameFile(projectId: string, oldPath: string, newPath: string) {
    const endpoint = `/ide/files/rename`;
    const body = { oldPath, newPath };
    const result = await this.makeContainerRequest(projectId, endpoint, 'POST', body);
    return {
      success: result.success,
      oldPath: result.oldPath,
      newPath: result.newPath,
      itemType: result.itemType || 'file',
      message: result.message
    };
  }

  async runCommand(projectId: string, command: string, cwd: string = '') {
    const endpoint = `/ide/command/run`;
    const body = { command, cwd };
    const result = await this.makeContainerRequest(projectId, endpoint, 'POST', body);
    return {
      stdout: result.stdout,
      stderr: result.stderr,
    };
  }

  async buildProject(projectId: string) {
    const endpoint = `/ide/project/build`;
    const result = await this.makeContainerRequest(projectId, endpoint, 'POST');
    return {
      stdout: result.stdout,
      stderr: result.stderr,
    };
  }

  async startDevServer(projectId: string) {
    const endpoint = `/ide/project/dev-server/start`;
    return this.makeContainerRequest(projectId, endpoint, 'POST');
  }

  async stopDevServer(projectId: string) {
    const endpoint = `/ide/project/dev-server/stop`;
    return this.makeContainerRequest(projectId, endpoint, 'POST');
  }

  async getProjectInfo(projectId: string) {
    const endpoint = `/ide/project/info`;
    return this.makeContainerRequest(projectId, endpoint);
  }

  async getProjectUrls(projectId: string) {
    try {
      const container = await this.getContainerStatus(projectId);
      if (!container.publicUrl) {
        throw new Error('Container not accessible');
      }

      // Use nginx configuration:
      // - Port 80: Production build (nginx serves static files) + API proxy
      // - Port 3000: Development server (direct access)
      return {
        production: container.publicUrl, // Port 80 - production build (nginx serves static files)
        development: `${container.publicUrl}:3000`, // Port 3000 - development mode (direct Vite dev server)
        api: `${container.publicUrl}/api` // Port 80 - IDE API (nginx proxy to port 8080)
      };
    } catch (error) {
      this.logger.error(`Failed to get project URLs for ${projectId}:`, error);
      throw error;
    }
  }

  async getDevServerStatus(projectId: string) {
    const endpoint = `/dev-server/status`;
    return this.makeContainerRequest(projectId, endpoint);
  }
}
