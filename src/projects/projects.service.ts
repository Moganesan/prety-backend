import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ECSService } from '../ecs/ecs.service';
import { CreateProjectInput } from './dto/create-project.input';
import { ModifyProjectInput } from './dto/modify-project.input';
import { CreateProjectResult, ModifyProjectResult, Project } from './entities/project.entity';

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private ecsService: ECSService,
  ) { }

  async createProject(userId: string, data: CreateProjectInput): Promise<CreateProjectResult> {
    // 1. Create project record in database
    const project = await this.prisma.project.create({
      data: {
        userId,
        name: data.name,
        prompt: data.prompt,
        template: data.template || 'vite-react-ts', // Default template
        deploymentStatus: 'INITIALIZING',
        aiModel: 'claude-4-sonnet', // Default AI model
        description: data.prompt, // Use prompt as description initially
      },
    });

    // 2. Generate subdomain for the project
    const subdomain = `project-${project.id}.prettyai.dev`;

    // 3. Use ECS hybrid approach: Task for setup, Service for hosting
    const containerResult = await this.ecsService.createContainerHybrid({
      projectId: project.id,
      userId: project.userId,
      templateName: project.template,
      prompt: project.prompt,
      port: 3000,
    });

    // 4. Update project with container info
    await this.prisma.project.update({
      where: { id: project.id },
      data: {
        taskArn: containerResult.taskArn,
        clusterName: containerResult.clusterName,
        deploymentStatus: containerResult.status,
        publicUrl: containerResult.publicUrl,
      },
    });

    // 5. Return result with project and container info
    return {
      project: {
        ...project,
        taskArn: containerResult.taskArn,
        clusterName: containerResult.clusterName,
        publicUrl: containerResult.publicUrl,
      },
      taskArn: containerResult.taskArn,
      clusterName: containerResult.clusterName,
      status: containerResult.status,
      publicUrl: containerResult.publicUrl,
    };
  }

  async modifyProject(userId: string, projectId: string, data: ModifyProjectInput): Promise<ModifyProjectResult> {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Update project status to modifying
    await this.prisma.project.update({
      where: { id: projectId },
      data: { deploymentStatus: 'MODIFYING' },
    });

    try {
      // 3. Use optimized ephemeral build for modifications
      const buildConfig = {
        projectId,
        userId,
        templateName: project.template,
        prompt: data.modificationPrompt,
        port: 3000,
      };

      // Run ephemeral build task (optimized with Fargate Spot)
      const buildResult = await this.ecsService.runEphemeralBuild(buildConfig);

      // 4. Update project status to building
      await this.prisma.project.update({
        where: { id: projectId },
        data: {
          deploymentStatus: 'BUILDING',
          updatedAt: new Date(),
        },
      });

      // 5. Return result with build info
      return {
        project: {
          ...project,
          deploymentStatus: 'BUILDING',
        },
        taskArn: buildResult.taskArn,
        clusterName: buildResult.clusterName,
        status: buildResult.status,
        publicUrl: project.publicUrl, // Keep existing URL during build
      };
    } catch (error) {
      // 6. Update project status to failed if build fails
      await this.prisma.project.update({
        where: { id: projectId },
        data: { deploymentStatus: 'FAILED' },
      });
      throw error;
    }
  }

  async getProject(userId: string, projectId: string): Promise<Project | null> {
    return this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });
  }

  async getUserProjects(userId: string): Promise<Project[]> {
    return this.prisma.project.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deleteProject(userId: string, projectId: string): Promise<boolean> {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Stop container if running
    if (project.taskArn) {
      try {
        await this.ecsService.stopContainer(projectId);
      } catch (error) {
        console.error('Error stopping container:', error);
      }
    }

    // 3. Delete project from database
    await this.prisma.project.delete({
      where: { id: projectId },
    });

    return true;
  }

  async getProjectStatus(userId: string, projectId: string) {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Get container status from ECS service
    return this.ecsService.getContainerStatus(projectId);
  }

  async restartProject(userId: string, projectId: string) {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Use ECS service to restart container
    const containerResult = await this.ecsService.restartContainer(projectId);

    // 3. Update project status
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        deploymentStatus: containerResult.status,
        publicUrl: containerResult.publicUrl,
      },
    });

    return containerResult;
  }

  async getModificationHistory(userId: string, projectId: string) {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Get modification history from ECS service
    return this.ecsService.getModificationHistory(projectId);
  }
}
