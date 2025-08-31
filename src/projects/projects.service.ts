import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ECSService } from '../ecs/ecs.service';
import { UsersService } from '../users/users.service';
import { CreateProjectInput } from './dto/create-project.input';
import { ModifyProjectInput } from './dto/modify-project.input';
import { UpdateProjectInput } from './dto/update-project.input';
import { CreateProjectResult, ModifyProjectResult, PaginatedProjects, Project } from './entities/project.entity';
import { ProjectStatus } from '@prisma/client';

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private ecsService: ECSService,
    private usersService: UsersService,
  ) { }

  async createProject(userId: string, data: CreateProjectInput): Promise<CreateProjectResult> {

    // 2. Create project record in database
    const project = await this.prisma.project.create({
      data: {
        userId,
        name: data.name || null, // Allow null name - can be set later
        prompt: data.prompt,
        template: data.template || 'vite-react-ts', // Default template
        deploymentStatus: ProjectStatus.INITIALIZING,
        aiModel: 'claude-4-sonnet', // Default AI model
        description: data.prompt, // Use prompt as description initially
      },
    });

    // 1a. Record the user's prompt as a chat entry
    await this.prisma.userChat.create({
      data: {
        userId,
        prompt: data.prompt,
        projectId: project.id,
      },
    });

    // 2. Create container with Route 53 domain assignment
    const containerResult = await this.ecsService.createContainer({
      projectId: project.id,
      userId: project.userId,
      templateName: project.template,
      prompt: project.prompt,
      port: 3000,
    });

    // 3. Update project with container info
    await this.prisma.project.update({
      where: { id: project.id },
      data: {
        taskArn: containerResult.taskArn,
        clusterName: containerResult.clusterName,
        deploymentStatus: containerResult.status,
        publicUrl: containerResult.publicUrl,
      },
    });

    // 4. Return result with project and container info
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
      data: { deploymentStatus: ProjectStatus.MODIFYING },
    });

    try {
      // 3. Modify the project using the existing container
      const containerResult = await this.ecsService.modifyProject(projectId, data.modificationPrompt);

      // 3a. Record the modification prompt as a chat entry
      await this.prisma.userChat.create({
        data: {
          userId,
          prompt: data.modificationPrompt,
          projectId: projectId,
        },
      });

      // 4. Update project status to running
      await this.prisma.project.update({
        where: { id: projectId },
        data: {
          deploymentStatus: ProjectStatus.RUNNING,
          updatedAt: new Date(),
        },
      });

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
    } catch (error) {
      // 6. Update project status to failed if modification fails
      await this.prisma.project.update({
        where: { id: projectId },
        data: { deploymentStatus: ProjectStatus.FAILED },
      });
      throw error;
    }
  }

  async getProject(userId: string, projectId: string): Promise<Project | null> {
    return this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });
  }

  async updateProject(userId: string, projectId: string, data: UpdateProjectInput): Promise<Project> {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Update project metadata
    const updatedProject = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        name: data.name !== undefined ? data.name : project.name,
        description: data.description !== undefined ? data.description : project.description,
        isPublic: data.isPublic !== undefined ? data.isPublic : project.isPublic,
        updatedAt: new Date(),
      },
    });

    return updatedProject;
  }

  async getUserProjects(userId: string): Promise<Project[]> {
    return this.prisma.project.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getUserProjectsPaginated(
    userId: string,
    take: number = 10,
    skip: number = 0,
  ): Promise<PaginatedProjects> {
    // Get paginated projects
    const projects = await this.prisma.project.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      skip: skip,
    });


    const hasMore = projects.length > take;
    const projectsToReturn = projects.slice(0, take);

    return {
      projects: projectsToReturn,
      nextSkip: hasMore ? skip + take : null,
    };
  }

  async deleteProject(userId: string, projectId: string): Promise<boolean> {
    try {
      // 1. Verify project ownership
      const project = await this.prisma.project.findFirst({
        where: { id: projectId, userId },
      });

      if (!project) {
        throw new Error('Project not found or access denied');
      }

      // 2. Stop the container if running
      if (project.taskArn) {
        try {
          await this.ecsService.stopContainer(projectId);
        } catch (error) {
          console.error('Error stopping container:', error);
        }
      }

      // 3. Delete Route 53 DNS record
      if (project.publicUrl) {
        try {
          const subdomain = `project-${projectId}.prettyai.dev`;
          await this.ecsService.deleteDNSRecord(subdomain);
        } catch (error) {
          console.error('Error deleting DNS record:', error);
        }
      }

      // 4. Delete project from database
      await this.prisma.project.delete({
        where: { id: projectId },
      });

      return true;
    } catch (error) {
      console.error('Error deleting project:', error);
      return false;
    }
  }

  async getProjectStatus(userId: string, projectId: string) {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    return {
      projectId,
      taskArn: project.taskArn,
      status: project.deploymentStatus,
      publicUrl: project.publicUrl,
      lastUpdated: project.updatedAt,
    };
  }

  async restartProject(userId: string, projectId: string) {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Restart the container
    const containerResult = await this.ecsService.restartContainer(projectId);

    // 3. Update project with new container info
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        taskArn: containerResult.taskArn,
        clusterName: containerResult.clusterName,
        deploymentStatus: containerResult.status,
        publicUrl: containerResult.publicUrl,
        updatedAt: new Date(),
      },
    });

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

  async getModificationHistory(userId: string, projectId: string) {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Get modification history
    return this.ecsService.getModificationHistory(projectId);
  }

  async getProjectAIGenerations(userId: string, projectId: string) {
    // 1. Verify project ownership
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, userId },
    });

    if (!project) {
      throw new Error('Project not found or access denied');
    }

    // 2. Get AI generations for the project
    return this.prisma.aIGeneration.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
