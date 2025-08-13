import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class IDEService {
  private readonly logger = new Logger(IDEService.name);

  constructor(private readonly prisma: PrismaService) { }

  async getContainerStatus(projectId: string) {
    try {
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

      // Extract IP from public URL (assuming format like http://IP:PORT)
      const urlMatch = container.publicUrl.match(/http:\/\/([^:]+)/);
      if (!urlMatch) {
        throw new Error('Invalid public URL format');
      }

      const containerIp = urlMatch[1];
      const url = `http://${containerIp}:8080${endpoint}`;

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      this.logger.error(`Container request failed for project ${projectId}:`, error);
      throw error;
    }
  }

  // REST API Methods
  async listFiles(projectId: string, directory: string = '') {
    const endpoint = `/ide/files?directory=${encodeURIComponent(directory)}`;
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

      // Extract base URL (remove port if present)
      const baseUrl = container.publicUrl.replace(/:\d+$/, '');

      return {
        production: baseUrl, // Port 80 - production build (nginx serves static files)
        development: `${baseUrl}:3000`, // Port 3000 - development mode (direct Vite dev server)
        api: `${baseUrl}:8080` // Port 8080 - IDE API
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
