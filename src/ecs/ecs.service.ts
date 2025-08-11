import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ECSClient,
  RunTaskCommand,
  DescribeTasksCommand,
  StopTaskCommand,
  ListTasksCommand,
  ExecuteCommandCommand,
} from '@aws-sdk/client-ecs';
import {
  Route53Client,
  ChangeResourceRecordSetsCommand,
  ListResourceRecordSetsCommand,
} from '@aws-sdk/client-route-53';
import { PrismaService } from '../prisma/prisma.service';
import { TemplatesService } from '../templates/templates.service';
import {
  ECSContainerConfig,
  ECSContainerResult,
  ContainerStatus,
} from './entities/ecs-container.entity';
import { ProjectModification } from './entities/project-modification.entity';

@Injectable()
export class ECSService {
  private ecsClient: ECSClient;
  private route53Client: Route53Client;
  private clusterName: string;
  private taskDefinitionArn: string;
  private subnetId: string;
  private securityGroupId: string;
  private hostedZoneId: string;
  private domainName: string;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
    private templatesService: TemplatesService,
  ) {
    this.ecsClient = new ECSClient({
      region: this.configService.get('aws.region'),
      credentials: {
        accessKeyId: this.configService.get('aws.accessKeyId'),
        secretAccessKey: this.configService.get('aws.secretAccessKey'),
      },
    });

    this.route53Client = new Route53Client({
      region: this.configService.get('aws.region'),
      credentials: {
        accessKeyId: this.configService.get('aws.accessKeyId'),
        secretAccessKey: this.configService.get('aws.secretAccessKey'),
      },
    });

    this.clusterName = this.configService.get('aws.ecsClusterName');
    this.taskDefinitionArn = this.configService.get('aws.ecsTaskDefinitionArn');
    this.subnetId = this.configService.get('aws.subnetId');
    this.securityGroupId = this.configService.get('aws.securityGroupId');
    this.hostedZoneId = this.configService.get('aws.hostedZoneId');
    this.domainName = this.configService.get('aws.domainName') || 'prettyai.dev';
  }

  /**
   * Create a new project container with Route 53 domain assignment
   */
  async createContainer(
    config: ECSContainerConfig,
  ): Promise<ECSContainerResult> {
    try {
      // 1. Update project status to initializing
      await this.updateProjectStatus(config.projectId, 'INITIALIZING');

      // 2. Launch ECS task
      const taskResult = await this.runECSTask(config);

      // 3. Create Route 53 DNS record for the project
      const subdomain = `project-${config.projectId}.${this.domainName}`;
      await this.createDNSRecord(subdomain, taskResult.publicUrl);

      // 4. Update project with task information and domain
      await this.updateProjectWithTask(config.projectId, taskResult.taskArn, subdomain);
      await this.updateProjectStatus(config.projectId, taskResult.status);

      return {
        ...taskResult,
        publicUrl: `https://${subdomain}`,
      };
    } catch (error) {
      console.error('Error creating ECS container:', error);

      // Update project status to failed
      await this.updateProjectStatus(config.projectId, 'FAILED');
      throw error;
    }
  }

  /**
   * Modify an existing project
   */
  async modifyProject(
    projectId: string,
    modificationPrompt: string,
  ): Promise<ECSContainerResult> {
    try {
      // 1. Get existing project
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: {
          taskArn: true,
          template: true,
          prompt: true,
          userId: true,
          deploymentStatus: true,
        },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      // 2. Update project status
      await this.updateProjectStatus(projectId, 'MODIFYING');

      // 3. Check if we have a running container with existing project
      const hasRunningProject = await this.checkRunningProjectSetup(
        projectId,
        project.taskArn,
      );

      if (hasRunningProject) {
        // 4. Modify existing project in running container
        console.log(
          `🔄 Modifying existing project in running container: ${project.taskArn}`,
        );
        const result = await this.modifyExistingContainer(
          projectId,
          project.taskArn,
          modificationPrompt,
        );
        console.log('✅ Successfully modified existing project');
        return result;
      } else {
        // 5. Create new container with new project
        console.log('🆕 No running project found - creating new project');
        const config: ECSContainerConfig = {
          projectId,
          userId: project.userId,
          templateName: project.template,
          prompt: project.prompt,
        };

        return await this.createContainer(config);
      }
    } catch (error) {
      console.error('Error modifying project:', error);
      await this.updateProjectStatus(projectId, 'FAILED');
      throw error;
    }
  }

  /**
   * Get container status
   */
  async getContainerStatus(projectId: string): Promise<ContainerStatus | null> {
    try {
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { taskArn: true, deploymentStatus: true, publicUrl: true },
      });

      if (!project?.taskArn) {
        return null;
      }

      const taskStatus = await this.getTaskStatus(project.taskArn);

      return {
        projectId,
        taskArn: project.taskArn,
        status: taskStatus.status,
        publicUrl: taskStatus.publicUrl,
        logs: taskStatus.logs,
        lastUpdated: new Date(),
      };
    } catch (error) {
      console.error('Error getting container status:', error);
      return null;
    }
  }

  /**
   * Stop a container
   */
  async stopContainer(projectId: string): Promise<void> {
    try {
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { taskArn: true },
      });

      if (!project?.taskArn) {
        throw new Error('No active container found for this project');
      }

      await this.stopTask(project.taskArn);
      await this.updateProjectStatus(projectId, 'STOPPED');
    } catch (error) {
      console.error('Error stopping container:', error);
      throw error;
    }
  }

  /**
   * List all active containers
   */
  async listActiveContainers(): Promise<ContainerStatus[]> {
    try {
      const command = new ListTasksCommand({
        cluster: this.clusterName,
        desiredStatus: 'RUNNING',
      });

      const response = await this.ecsClient.send(command);

      if (!response.taskArns || response.taskArns.length === 0) {
        return [];
      }

      const tasks = await this.describeTasks(response.taskArns);

      return tasks.map((task) => ({
        projectId: this.extractProjectIdFromTask(task),
        taskArn: task.taskArn!,
        status: task.lastStatus as string,
        publicUrl: this.getPublicUrl(task),
        lastUpdated: new Date(),
      }));
    } catch (error) {
      console.error('Error listing active containers:', error);
      return [];
    }
  }

  /**
   * Restart a container
   */
  async restartContainer(projectId: string): Promise<ECSContainerResult> {
    try {
      // 1. Get existing project
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { taskArn: true, deploymentStatus: true },
      });

      if (!project?.taskArn) {
        throw new Error('No container found for this project');
      }

      // 2. Update project status
      await this.updateProjectStatus(projectId, 'INITIALIZING');

      // 3. Restart the container
      console.log(`🔄 Restarting container: ${project.taskArn}`);
      const result = await this.restartStoppedContainer(
        projectId,
        project.taskArn,
        '',
      );

      console.log('✅ Successfully restarted container');
      return result;
    } catch (error) {
      console.error('Error restarting container:', error);
      await this.updateProjectStatus(projectId, 'FAILED');
      throw error;
    }
  }

  /**
   * Run ECS task with optimized configuration
   */
  private async runECSTask(
    config: ECSContainerConfig,
  ): Promise<ECSContainerResult> {
    // Fetch template S3 info from database
    const template = await this.templatesService.getTemplateByName(
      config.templateName,
    );
    if (!template) {
      throw new Error(`Template '${config.templateName}' not found`);
    }

    console.log(template);

    const taskName = `project-${config.projectId}-${Date.now()}`;

    const command = new RunTaskCommand({
      cluster: this.clusterName,
      taskDefinition: this.taskDefinitionArn,
      launchType: 'FARGATE',
      capacityProviderStrategy: [
        { capacityProvider: 'FARGATE_SPOT', weight: 1 }, // Use Spot for cost optimization
        { capacityProvider: 'FARGATE', weight: 0 }
      ],
      networkConfiguration: {
        awsvpcConfiguration: {
          subnets: [this.subnetId],
          securityGroups: [this.securityGroupId],
          assignPublicIp: 'ENABLED', // Enable public IP for direct access
        },
      },
      overrides: {
        containerOverrides: [
          {
            name: 'vite-react-ts',
            environment: [
              {
                name: 'GITHUB_TOKEN',
                value: this.configService.get('github.token'),
              },
              {
                name: 'PROJECT_ID',
                value: config.projectId,
              },
              {
                name: 'USER_ID',
                value: config.userId,
              },
              {
                name: 'TEMPLATE_S3_BUCKET',
                value: template.s3Bucket,
              },
              {
                name: 'TEMPLATE_S3_KEY',
                value: template.s3Key,
              },
              {
                name: 'CLI_TOOL_S3_BUCKET',
                value: this.configService.get('cliTool.s3Bucket'),
              },
              {
                name: 'CLI_TOOL_S3_KEY',
                value: this.configService.get('cliTool.s3Key'),
              },
              {
                name: 'PROMPT',
                value: config.prompt,
              },
              {
                name: 'PORT',
                value: (config.port || 3000).toString(),
              },
              {
                name: 'ANTHROPIC_API_KEY',
                value: this.configService.get('anthropic.apiKey') || '',
              },
              {
                name: 'BACKEND_URL',
                value: this.configService.get('backend.url'),
              },
              {
                name: 'AWS_REGION',
                value: this.configService.get('aws.region'),
              },
            ],
            memory: parseInt(config.memory || '1024'),
            cpu: parseInt(config.cpu || '512'),
          },
        ],
      },
      tags: [
        {
          key: 'ProjectId',
          value: config.projectId,
        },
        {
          key: 'UserId',
          value: config.userId,
        },
        {
          key: 'Type',
          value: 'project-container',
        },
      ],
    });

    const response = await this.ecsClient.send(command);
    const task = response.tasks?.[0];

    if (!task?.taskArn) {
      throw new Error('Failed to launch ECS task');
    }

    // Get the actual status from the ECS response
    const actualStatus = task.lastStatus || 'PENDING';

    return {
      taskArn: task.taskArn,
      clusterName: this.clusterName,
      status: actualStatus as 'PENDING' | 'RUNNING' | 'STOPPED' | 'FAILED',
      publicUrl: this.getPublicUrl(task),
    };
  }

  /**
   * Get task status
   */
  private async getTaskStatus(taskArn: string): Promise<ECSContainerResult> {
    const command = new DescribeTasksCommand({
      cluster: this.clusterName,
      tasks: [taskArn],
    });

    const response = await this.ecsClient.send(command);
    const task = response.tasks?.[0];

    if (!task) {
      throw new Error('Task not found');
    }

    return {
      taskArn: task.taskArn!,
      clusterName: this.clusterName,
      status: task.lastStatus as any,
      publicUrl: this.getPublicUrl(task),
      logs: await this.getTaskLogs(taskArn),
    };
  }

  /**
   * Describe multiple tasks
   */
  private async describeTasks(taskArns: string[]): Promise<any[]> {
    const command = new DescribeTasksCommand({
      cluster: this.clusterName,
      tasks: taskArns,
    });

    const response = await this.ecsClient.send(command);
    return response.tasks || [];
  }

  /**
   * Stop a task
   */
  private async stopTask(taskArn: string): Promise<void> {
    const command = new StopTaskCommand({
      cluster: this.clusterName,
      task: taskArn,
    });

    await this.ecsClient.send(command);
  }

  /**
   * Get public URL from task
   */
  private getPublicUrl(task: any): string | undefined {
    // For Fargate tasks, we need to get the public IP differently
    // Method 1: Try to get from task metadata
    let publicIp = task.attachments?.[0]?.details?.find(
      (detail: any) => detail.name === 'publicIp',
    )?.value;

    // Method 2: For Fargate, try to get from network interface
    if (!publicIp && task.attachments) {
      const networkInterface = task.attachments.find(
        (attachment: any) => attachment.type === 'ElasticNetworkInterface'
      );

      if (networkInterface) {
        publicIp = networkInterface.details?.find(
          (detail: any) => detail.name === 'publicIp'
        )?.value;
      }
    }

    // Method 3: Try to get from task environment or tags
    if (!publicIp) {
      // This will be populated by the startup script
      const taskTags = task.tags || [];
      const publicIpTag = taskTags.find((tag: any) => tag.key === 'PublicIP');
      if (publicIpTag) {
        publicIp = publicIpTag.value;
      }
    }

    if (publicIp) {
      return `http://${publicIp}:3000`;
    }

    return undefined;
  }

  /**
   * Get task logs
   */
  private async getTaskLogs(taskArn: string): Promise<string> {
    // This would integrate with CloudWatch logs
    // For now, return a placeholder
    return `Logs for task ${taskArn}`;
  }

  /**
   * Extract project ID from task
   */
  private extractProjectIdFromTask(task: any): string {
    // Extract project ID from task tags
    const projectTag = task.tags?.find((tag: any) => tag.key === 'ProjectId');
    return projectTag?.value || 'unknown';
  }

  /**
   * Update project status
   */
  private async updateProjectStatus(
    projectId: string,
    status: string,
  ): Promise<void> {
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        deploymentStatus: status,
        updatedAt: new Date(),
      },
    });
  }

  /**
   * Update project with task information
   */
  private async updateProjectWithTask(
    projectId: string,
    taskArn: string,
    publicUrl: string,
  ): Promise<void> {
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        taskArn,
        clusterName: this.clusterName,
        deploymentStatus: 'PENDING',
        publicUrl,
        updatedAt: new Date(),
      },
    });
  }

  /**
   * Modify existing container
   */
  private async modifyExistingContainer(
    projectId: string,
    taskArn: string,
    modificationPrompt: string,
  ): Promise<ECSContainerResult> {
    try {
      // 1. Track the modification in database
      await this.trackModification(projectId, modificationPrompt);

      // 2. Check the task status - handle different states
      const taskStatus = await this.getTaskStatus(taskArn);
      console.log(`📊 Task status: ${taskStatus.status}`);

      if (taskStatus.status === 'STOPPED' || taskStatus.status === 'FAILED') {
        throw new Error(
          `Task is not running. Current status: ${taskStatus.status}`,
        );
      }

      // 3. Execute modification command in existing container
      console.log(
        `🔄 Executing modification in existing container: ${taskArn}`,
      );
      const command = new ExecuteCommandCommand({
        cluster: this.clusterName,
        task: taskArn,
        container: 'vite-react-ts',
        command: `/bin/bash -c "cd /app/projects/${projectId}/template && npx --prefix /app/cli-tool/pretty-cli pretty run '${modificationPrompt}' && npm run build && serve -s dist -l 3000 &"`,
        interactive: false,
      });

      await this.ecsClient.send(command);

      // 4. Update project status to RUNNING
      await this.updateProjectStatus(projectId, 'RUNNING');

      // 5. Return the existing container info
      return {
        taskArn,
        clusterName: this.clusterName,
        status: 'RUNNING',
        publicUrl: taskStatus.publicUrl,
      };
    } catch (error) {
      console.error('Error modifying existing container:', error);
      await this.updateProjectStatus(projectId, 'FAILED');
      throw error;
    }
  }

  /**
   * Restart stopped container
   */
  private async restartStoppedContainer(
    projectId: string,
    taskArn: string,
    modificationPrompt?: string,
  ): Promise<ECSContainerResult> {
    try {
      // 1. Track the modification if provided
      if (modificationPrompt) {
        await this.trackModification(projectId, modificationPrompt);
      }

      // 2. Build the restart command
      let restartCommand = `/bin/bash -c "cd /app/projects/${projectId}/template && npm run dev -- --host 0.0.0.0 --port 3000 &"`;

      // 3. If modification is provided, include it in the command
      if (modificationPrompt) {
        restartCommand = `/bin/bash -c "cd /app/projects/${projectId}/template && npx --prefix /app/cli-tool/pretty-cli pretty run '${modificationPrompt}' && npm run build && npm run dev -- --host 0.0.0.0 --port 3000 &"`;
      }

      // 4. Execute restart command in existing container
      console.log(
        `🔄 Executing restart command in existing container: ${taskArn}`,
      );
      const command = new ExecuteCommandCommand({
        cluster: this.clusterName,
        task: taskArn,
        container: 'vite-react-ts',
        command: restartCommand,
        interactive: false,
      });

      await this.ecsClient.send(command);

      // 5. Update project status to RUNNING
      await this.updateProjectStatus(projectId, 'RUNNING');

      // 6. Return the existing container info
      const taskStatus = await this.getTaskStatus(taskArn);
      return {
        taskArn,
        clusterName: this.clusterName,
        status: 'RUNNING',
        publicUrl: taskStatus.publicUrl,
      };
    } catch (error) {
      console.error('Error restarting stopped container:', error);
      await this.updateProjectStatus(projectId, 'FAILED');
      throw error;
    }
  }

  /**
   * Track modification in database
   */
  private async trackModification(
    projectId: string,
    modificationPrompt: string,
  ): Promise<void> {
    try {
      // Create a modification record in database
      await this.prisma.projectModification.create({
        data: {
          projectId,
          modificationPrompt,
          status: 'PENDING',
        },
      });
    } catch (error) {
      console.error('Error tracking modification:', error);
    }
  }

  /**
   * Get modification history
   */
  async getModificationHistory(
    projectId: string,
  ): Promise<ProjectModification[]> {
    try {
      const modifications = await this.prisma.projectModification.findMany({
        where: { projectId },
        orderBy: { timestamp: 'desc' },
        select: {
          id: true,
          projectId: true,
          modificationPrompt: true,
          status: true,
          timestamp: true,
          completedAt: true,
          errorMessage: true,
          changesSummary: true,
        },
      });
      return modifications;
    } catch (error) {
      console.error('Error getting modification history:', error);
      return [];
    }
  }

  /**
   * Update modification status
   */
  async updateModificationStatus(
    modificationId: string,
    status: string,
    changesSummary?: string,
    errorMessage?: string,
  ): Promise<void> {
    try {
      await this.prisma.projectModification.update({
        where: { id: modificationId },
        data: {
          status,
          completedAt:
            status === 'SUCCESS' || status === 'FAILED' ? new Date() : null,
          changesSummary,
          errorMessage,
        },
      });
    } catch (error) {
      console.error('Error updating modification status:', error);
    }
  }

  /**
   * Check if project is running
   */
  private async checkRunningProjectSetup(
    projectId: string,
    taskArn: string | null,
  ): Promise<boolean> {
    if (!taskArn) {
      return false;
    }

    try {
      // Check if task is running
      const taskStatus = await this.getTaskStatus(taskArn);
      if (taskStatus.status === 'RUNNING') {
        console.log(
          `✅ Found running container with existing project: ${taskArn}`,
        );
        return true;
      } else {
        console.log(
          `📊 Container status is ${taskStatus.status} - no running project to modify`,
        );
        return false;
      }
    } catch (error) {
      console.error('Error checking running project setup:', error);
      return false;
    }
  }

  /**
   * Create Route 53 DNS record for project
   */
  private async createDNSRecord(subdomain: string, publicUrl: string): Promise<void> {
    try {
      // Extract IP address from public URL
      const ipMatch = publicUrl.match(/http:\/\/([^:]+)/);
      if (!ipMatch) {
        console.warn(`Could not extract IP from public URL: ${publicUrl}`);
        return;
      }

      const publicIp = ipMatch[1];

      const command = new ChangeResourceRecordSetsCommand({
        HostedZoneId: this.hostedZoneId,
        ChangeBatch: {
          Changes: [{
            Action: 'UPSERT',
            ResourceRecordSet: {
              Name: subdomain,
              Type: 'A',
              TTL: 300,
              ResourceRecords: [{
                Value: publicIp
              }]
            }
          }]
        }
      });

      await this.route53Client.send(command);
      console.log(`✅ Created DNS record: ${subdomain} -> ${publicIp}`);
    } catch (error) {
      console.error('Error creating DNS record:', error);
      throw error;
    }
  }

  /**
   * Delete Route 53 DNS record for project
   */
  async deleteDNSRecord(subdomain: string): Promise<void> {
    try {
      const command = new ChangeResourceRecordSetsCommand({
        HostedZoneId: this.hostedZoneId,
        ChangeBatch: {
          Changes: [{
            Action: 'DELETE',
            ResourceRecordSet: {
              Name: subdomain,
              Type: 'A',
              TTL: 300,
              ResourceRecords: [{
                Value: '0.0.0.0' // Placeholder for deletion
              }]
            }
          }]
        }
      });

      await this.route53Client.send(command);
      console.log(`✅ Deleted DNS record: ${subdomain}`);
    } catch (error) {
      console.error('Error deleting DNS record:', error);
      // Don't throw error for deletion failures
    }
  }

  /**
   * Get tier-based resource allocation
   */
  private getTierResources(userTier: string) {
    const allocations = {
      free: { cpu: '256', memory: '512', maxIdleMinutes: 30, spotEnabled: true },
      pro: { cpu: '512', memory: '1024', maxIdleMinutes: 120, spotEnabled: false },
      enterprise: { cpu: '1024', memory: '2048', maxIdleMinutes: 480, spotEnabled: false },
    };
    return allocations[userTier] || allocations.free;
  }

  /**
   * Setup idle monitoring for project
   */
  async setupIdleMonitoring(projectId: string, userTier: string): Promise<void> {
    const maxIdleMinutes = this.getTierResources(userTier).maxIdleMinutes;

    // Schedule idle cleanup using CloudWatch Events
    // This would integrate with your existing monitoring system
    console.log(`Setting up idle monitoring for project ${projectId} - max idle: ${maxIdleMinutes} minutes`);

    // TODO: Implement CloudWatch Events rule for idle detection
    // This could trigger a Lambda function that calls stopIdleProject()
  }

  /**
   * Stop idle project
   */
  async stopIdleProject(projectId: string): Promise<void> {
    try {
      // Find the project's task
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
      });

      if (project?.taskArn) {
        await this.stopTask(project.taskArn);
        await this.updateProjectStatus(projectId, 'STOPPED');
        console.log(`Stopped idle project: ${projectId}`);
      }
    } catch (error) {
      console.error(`Error stopping idle project ${projectId}:`, error);
    }
  }
}
