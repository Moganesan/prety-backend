import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ECSClient,
  RunTaskCommand,
  DescribeTasksCommand,
  StopTaskCommand,
  ListTasksCommand,
  ExecuteCommandCommand,
  CreateServiceCommand,
  UpdateServiceCommand,
  DeleteServiceCommand,
  DescribeServicesCommand,
  ListServicesCommand,
} from '@aws-sdk/client-ecs';
import {
  ElasticLoadBalancingV2Client,
  CreateTargetGroupCommand,
  CreateRuleCommand,
  DescribeTargetGroupsCommand,
  DescribeRulesCommand,
  DeleteTargetGroupCommand,
} from '@aws-sdk/client-elastic-load-balancing-v2';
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
  private elbv2Client: ElasticLoadBalancingV2Client;
  private route53Client: Route53Client;
  private clusterName: string;
  private taskDefinitionArn: string;
  private subnetId: string;
  private securityGroupId: string;
  private albArn: string;
  private listenerArn: string;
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

    this.elbv2Client = new ElasticLoadBalancingV2Client({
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
    this.albArn = this.configService.get('aws.albArn');
    this.listenerArn = this.configService.get('aws.listenerArn');
    this.hostedZoneId = this.configService.get('aws.hostedZoneId');
    this.domainName = this.configService.get('aws.domainName') || 'prettyai.dev';
  }

  async createContainer(
    config: ECSContainerConfig,
  ): Promise<ECSContainerResult> {
    try {
      // 1. Update project status to initializing
      await this.updateProjectStatus(config.projectId, 'INITIALIZING');

      // 2. Launch ECS task
      const taskResult = await this.runECSTask(config);

      // 3. Update project with task information and actual status
      await this.updateProjectWithTask(config.projectId, taskResult.taskArn);
      await this.updateProjectStatus(config.projectId, taskResult.status);

      return taskResult;
    } catch (error) {
      console.error('Error creating ECS container:', error);

      // Update project status to failed
      await this.updateProjectStatus(config.projectId, 'FAILED');
      throw error;
    }
  }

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
        // 5. Create new container with new project (no existing project to modify)
        console.log('🆕 No running project found - creating new project');
        const config: ECSContainerConfig = {
          projectId,
          userId: project.userId,
          templateName: project.template, // Use templateName from project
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
      networkConfiguration: {
        awsvpcConfiguration: {
          subnets: [this.subnetId],
          securityGroups: [this.securityGroupId],
          assignPublicIp: 'ENABLED',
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
    };
  }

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

  private async describeTasks(taskArns: string[]): Promise<any[]> {
    const command = new DescribeTasksCommand({
      cluster: this.clusterName,
      tasks: taskArns,
    });

    const response = await this.ecsClient.send(command);
    return response.tasks || [];
  }

  private async stopTask(taskArn: string): Promise<void> {
    const command = new StopTaskCommand({
      cluster: this.clusterName,
      task: taskArn,
    });

    await this.ecsClient.send(command);
  }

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

  private async getTaskLogs(taskArn: string): Promise<string> {
    // This would integrate with CloudWatch logs
    // For now, return a placeholder
    return `Logs for task ${taskArn}`;
  }

  private extractProjectIdFromTask(task: any): string {
    // Extract project ID from task tags
    const projectTag = task.tags?.find((tag: any) => tag.key === 'ProjectId');
    return projectTag?.value || 'unknown';
  }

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

  private async updateProjectWithTask(
    projectId: string,
    taskArn: string,
  ): Promise<void> {
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        taskArn,
        clusterName: this.clusterName,
        deploymentStatus: 'PENDING',
        updatedAt: new Date(),
      },
    });
  }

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
        container: this.configService.get('aws.ecsClusterName'), // Use the actual container name from your ECS task definition
        command: `/bin/bash -c "cd /app/projects/${projectId}/template && npx --prefix /app/cli-tool/pretty-cli pretty run '$prompt' && npm run build && serve -s dist -l 3000 &"`,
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
        restartCommand = `/bin/bash -c "cd /app/projects/${projectId}/template && pretty modify '${modificationPrompt}' && npm run build && npm run dev -- --host 0.0.0.0 --port 3000 &"`;
      }

      // 4. Execute restart command in existing container
      console.log(
        `🔄 Executing restart command in existing container: ${taskArn}`,
      );
      const command = new ExecuteCommandCommand({
        cluster: this.clusterName,
        task: taskArn,
        container: 'pretty-deployments',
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

  // ===== OPTIMIZED SERVICE-BASED APPROACH =====

  /**
   * Create or update an ECS service for persistent project hosting
   */
  async createOrUpdateService(
    projectId: string,
    domain: string,
    port: number = 3000,
  ): Promise<ECSContainerResult> {
    try {
      const serviceName = `project-${projectId}`;

      // Check if service already exists
      const existingService = await this.getService(serviceName);

      if (existingService) {
        // Update existing service
        return this.updateService(serviceName, projectId, domain, port);
      } else {
        // Create new service
        return this.createService(serviceName, projectId, domain, port);
      }
    } catch (error) {
      console.error('Error creating/updating service:', error);
      throw error;
    }
  }

  /**
   * Create a new ECS service with ALB integration
   */
  private async createService(
    serviceName: string,
    projectId: string,
    domain: string,
    port: number,
  ): Promise<ECSContainerResult> {
    try {
      // 1. Get project details for environment variables
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { userId: true, template: true, prompt: true },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      // 2. Get template S3 info
      const template = await this.templatesService.getTemplateByName(project.template);
      if (!template) {
        throw new Error(`Template '${project.template}' not found`);
      }

      // 3. Create target group
      const targetGroupArn = await this.createTargetGroup(projectId, port);

      // 4. Create ALB listener rule for subdomain routing
      await this.createListenerRule(domain, targetGroupArn);

      // 5. Create Route 53 DNS record
      await this.createDNSRecord(domain, targetGroupArn);

      // 6. Create ECS service 
      // Note: ECS Services cannot override environment variables at runtime like Tasks can
      // Environment variables are set during initial Task creation in createContainerHybrid
      const command = new CreateServiceCommand({
        cluster: this.clusterName,
        serviceName,
        taskDefinition: this.taskDefinitionArn,
        desiredCount: 1,
        capacityProviderStrategy: [
          { capacityProvider: 'FARGATE', base: 1, weight: 1 },
          { capacityProvider: 'FARGATE_SPOT', weight: 2 }
        ],
        networkConfiguration: {
          awsvpcConfiguration: {
            subnets: [this.subnetId], // Private subnets preferred
            securityGroups: [this.securityGroupId],
            assignPublicIp: 'DISABLED' // No direct public access
          }
        },
        loadBalancers: [{
          targetGroupArn,
          containerName: 'vite-react-ts',
          containerPort: port
        }],
        enableExecuteCommand: true,
        healthCheckGracePeriodSeconds: 60,

        tags: [
          { key: 'ProjectId', value: projectId },
          { key: 'Type', value: 'hosting-service' },
          { key: 'Domain', value: domain }
        ]
      });

      const response = await this.ecsClient.send(command);
      const service = response.service;

      if (!service?.serviceArn) {
        throw new Error('Failed to create ECS service');
      }

      // 5. Update project with service information
      await this.updateProjectWithService(projectId, service.serviceArn, domain);

      return {
        taskArn: service.serviceArn, // Use service ARN instead of task ARN
        clusterName: this.clusterName,
        status: 'PENDING',
        serviceName: service.serviceName,
        publicUrl: `https://${domain}`
      };
    } catch (error) {
      console.error('Error creating service:', error);
      throw error;
    }
  }

  /**
   * Update existing ECS service
   */
  private async updateService(
    serviceName: string,
    projectId: string,
    domain: string,
    port: number,
  ): Promise<ECSContainerResult> {
    try {
      const command = new UpdateServiceCommand({
        cluster: this.clusterName,
        service: serviceName,
        taskDefinition: this.taskDefinitionArn,
        capacityProviderStrategy: [
          { capacityProvider: 'FARGATE', base: 1, weight: 1 },
          { capacityProvider: 'FARGATE_SPOT', weight: 2 }
        ]
      });

      const response = await this.ecsClient.send(command);
      const service = response.service;

      if (!service?.serviceArn) {
        throw new Error('Failed to update ECS service');
      }

      return {
        taskArn: service.serviceArn,
        clusterName: this.clusterName,
        status: 'RUNNING',
        serviceName: service.serviceName,
        publicUrl: `https://${domain}`
      };
    } catch (error) {
      console.error('Error updating service:', error);
      throw error;
    }
  }

  /**
   * Run ephemeral build task (optimized for cost with Fargate Spot)
   */
  async runEphemeralBuild(config: ECSContainerConfig): Promise<ECSContainerResult> {
    try {
      const taskName = `build-${config.projectId}-${Date.now()}`;

      const command = new RunTaskCommand({
        cluster: this.clusterName,
        taskDefinition: this.taskDefinitionArn,
        capacityProviderStrategy: [
          { capacityProvider: 'FARGATE_SPOT', weight: 1 }  // Prefer Spot for builds
        ],
        networkConfiguration: {
          awsvpcConfiguration: {
            subnets: [this.subnetId],
            securityGroups: [this.securityGroupId],
            assignPublicIp: 'DISABLED'
          }
        },
        overrides: {
          containerOverrides: [{
            name: 'vite-react-ts',
            environment: [
              { name: 'PROJECT_ID', value: config.projectId },
              { name: 'USER_ID', value: config.userId },
              { name: 'TEMPLATE_S3_BUCKET', value: config.templateName },
              { name: 'PROMPT', value: config.prompt },
              { name: 'BUILD_TYPE', value: 'ephemeral' },
              { name: 'PORT', value: (config.port || 3000).toString() }
            ],
            memory: parseInt(config.memory || '1024'),
            cpu: parseInt(config.cpu || '512')
          }]
        },
        tags: [
          { key: 'ProjectId', value: config.projectId },
          { key: 'Type', value: 'ephemeral-build' },
          { key: 'AutoStop', value: 'true' }
        ]
      });

      const response = await this.ecsClient.send(command);
      const task = response.tasks?.[0];

      if (!task?.taskArn) {
        throw new Error('Failed to launch ephemeral build task');
      }

      // Auto-stop after build completion (5 minutes)
      setTimeout(() => {
        this.stopTask(task.taskArn).catch(console.error);
      }, 5 * 60 * 1000);

      return {
        taskArn: task.taskArn,
        clusterName: this.clusterName,
        status: task.lastStatus as any,
      };
    } catch (error) {
      console.error('Error running ephemeral build:', error);
      throw error;
    }
  }

  /**
   * Create target group for ALB
   */
  private async createTargetGroup(projectId: string, port: number): Promise<string> {
    try {
      const targetGroupName = `tg-project-${projectId}`;

      const command = new CreateTargetGroupCommand({
        Name: targetGroupName,
        Protocol: 'HTTP',
        Port: port,
        VpcId: this.configService.get('aws.vpcId'),
        TargetType: 'ip',
        HealthCheckProtocol: 'HTTP',
        HealthCheckPath: '/',
        HealthCheckIntervalSeconds: 30,
        HealthCheckTimeoutSeconds: 5,
        HealthyThresholdCount: 2,
        UnhealthyThresholdCount: 3,
        Tags: [
          { Key: 'ProjectId', Value: projectId },
          { Key: 'Type', Value: 'target-group' }
        ]
      });

      const response = await this.elbv2Client.send(command);
      return response.TargetGroups?.[0]?.TargetGroupArn || '';
    } catch (error) {
      console.error('Error creating target group:', error);
      throw error;
    }
  }

  /**
   * Create ALB listener rule for host-based routing
   */
  private async createListenerRule(hostHeader: string, targetGroupArn: string): Promise<void> {
    try {
      const priority = await this.getNextListenerPriority();

      const command = new CreateRuleCommand({
        ListenerArn: this.listenerArn,
        Priority: priority,
        Conditions: [{
          Field: 'host-header',
          Values: [hostHeader]
        }],
        Actions: [{
          Type: 'forward',
          TargetGroupArn: targetGroupArn
        }]
      });

      await this.elbv2Client.send(command);
    } catch (error) {
      console.error('Error creating listener rule:', error);
      throw error;
    }
  }

  /**
   * Create Route 53 DNS record
   */
  private async createDNSRecord(domain: string, targetGroupArn: string): Promise<void> {
    try {
      const albDomainName = this.configService.get('aws.albDomainName');

      const command = new ChangeResourceRecordSetsCommand({
        HostedZoneId: this.hostedZoneId,
        ChangeBatch: {
          Changes: [{
            Action: 'UPSERT',
            ResourceRecordSet: {
              Name: domain,
              Type: 'CNAME',
              TTL: 300,
              ResourceRecords: [{
                Value: albDomainName
              }]
            }
          }]
        }
      });

      await this.route53Client.send(command);
    } catch (error) {
      console.error('Error creating DNS record:', error);
      throw error;
    }
  }

  /**
   * Get next available listener priority
   */
  private async getNextListenerPriority(): Promise<number> {
    try {
      const command = new DescribeRulesCommand({
        ListenerArn: this.listenerArn
      });

      const response = await this.elbv2Client.send(command);
      const rules = response.Rules || [];

      if (rules.length === 0) {
        return 1;
      }

      const priorities = rules
        .map(rule => rule.Priority)
        .filter(priority => priority !== undefined)
        .map(priority => parseInt(priority!.toString()))
        .sort((a, b) => a - b);

      return priorities[priorities.length - 1] + 1;
    } catch (error) {
      console.error('Error getting next listener priority:', error);
      return 1;
    }
  }

  /**
   * Get ECS service by name
   */
  private async getService(serviceName: string): Promise<any> {
    try {
      const command = new DescribeServicesCommand({
        cluster: this.clusterName,
        services: [serviceName]
      });

      const response = await this.ecsClient.send(command);
      return response.services?.[0];
    } catch (error) {
      console.error('Error getting service:', error);
      return null;
    }
  }

  /**
   * Update project with service information
   */
  private async updateProjectWithService(
    projectId: string,
    serviceArn: string,
    domain: string,
  ): Promise<void> {
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        taskArn: serviceArn, // Store service ARN instead of task ARN
        clusterName: this.clusterName,
        deploymentStatus: 'PENDING',
        publicUrl: `https://${domain}`,
        updatedAt: new Date(),
      },
    });
  }

  /**
   * Scale service to zero (for idle projects)
   */
  async scaleServiceToZero(serviceName: string): Promise<void> {
    try {
      const command = new UpdateServiceCommand({
        cluster: this.clusterName,
        service: serviceName,
        desiredCount: 0
      });

      await this.ecsClient.send(command);
    } catch (error) {
      console.error('Error scaling service to zero:', error);
      throw error;
    }
  }

  /**
   * Get all active services
   */
  async listActiveServices(): Promise<any[]> {
    try {
      const command = new ListServicesCommand({
        cluster: this.clusterName
      });

      const response = await this.ecsClient.send(command);
      const serviceArns = response.serviceArns || [];

      if (serviceArns.length === 0) {
        return [];
      }

      const services = await this.describeServices(serviceArns);
      return services.filter(service => service.desiredCount > 0);
    } catch (error) {
      console.error('Error listing active services:', error);
      return [];
    }
  }

  /**
   * Describe multiple services
   */
  private async describeServices(serviceArns: string[]): Promise<any[]> {
    try {
      const command = new DescribeServicesCommand({
        cluster: this.clusterName,
        services: serviceArns
      });

      const response = await this.ecsClient.send(command);
      return response.services || [];
    } catch (error) {
      console.error('Error describing services:', error);
      return [];
    }
  }

  /**
   * Stop idle projects to save costs
   */
  async stopIdleProjects(): Promise<void> {
    try {
      const idleThreshold = 30 * 60 * 1000; // 30 minutes

      const activeProjects = await this.prisma.project.findMany({
        where: {
          deploymentStatus: 'RUNNING',
          updatedAt: {
            lt: new Date(Date.now() - idleThreshold)
          }
        },
        select: {
          id: true,
          taskArn: true
        }
      });

      for (const project of activeProjects) {
        if (project.taskArn?.includes('service')) {
          // This is a service, scale to zero
          const serviceName = `project-${project.id}`;
          await this.scaleServiceToZero(serviceName);
          await this.updateProjectStatus(project.id, 'IDLE');
        } else if (project.taskArn) {
          // This is a direct task, stop it
          await this.stopTask(project.taskArn);
          await this.updateProjectStatus(project.id, 'STOPPED');
        }
      }
    } catch (error) {
      console.error('Error stopping idle projects:', error);
    }
  }

  // ===== HYBRID APPROACH SUPPORT =====

  /**
   * Check if optimized approach is enabled via environment variable
   */
  private isOptimizedApproachEnabled(): boolean {
    return this.configService.get('aws.useOptimizedApproach') === 'true';
  }

  /**
   * Create container using either direct task or optimized service approach
   */
  async createContainerHybrid(
    config: ECSContainerConfig,
  ): Promise<ECSContainerResult> {
    if (this.isOptimizedApproachEnabled()) {
      // For initial project setup, use direct task to set environment variables
      // Then migrate to service for persistent hosting
      console.log('🚀 Using hybrid approach: Task for setup, Service for hosting');

      // Step 1: Create container with environment variables (Task)
      const taskResult = await this.createContainer(config);

      // Step 2: Wait for task to complete setup, then migrate to service
      setTimeout(async () => {
        try {
          const subdomain = `project-${config.projectId}.${this.domainName}`;
          await this.createOrUpdateService(config.projectId, subdomain, config.port || 3000);
          console.log(`✅ Migrated project ${config.projectId} to service-based hosting`);
        } catch (error) {
          console.error(`❌ Failed to migrate project ${config.projectId} to service:`, error);
        }
      }, 2 * 60 * 1000); // Wait 2 minutes for setup to complete

      return taskResult;
    } else {
      // Use existing direct task approach
      return this.createContainer(config);
    }
  }

  /**
   * Modify project using either direct task or optimized service approach
   */
  async modifyProjectHybrid(
    projectId: string,
    modificationPrompt: string,
  ): Promise<ECSContainerResult> {
    if (this.isOptimizedApproachEnabled()) {
      // Use optimized ephemeral build approach
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { userId: true, template: true },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      const buildConfig = {
        projectId,
        userId: project.userId,
        templateName: project.template,
        prompt: modificationPrompt,
        port: 3000,
      };

      return this.runEphemeralBuild(buildConfig);
    } else {
      // Use existing direct task approach
      return this.modifyProject(projectId, modificationPrompt);
    }
  }

  /**
   * Migrate existing project from direct task to service-based approach
   */
  async migrateProjectToService(projectId: string): Promise<ECSContainerResult> {
    try {
      // 1. Get existing project
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: {
          id: true,
          taskArn: true,
          deploymentStatus: true,
        },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      // 2. Stop existing task if running
      if (project.taskArn && !project.taskArn.includes('service')) {
        try {
          await this.stopTask(project.taskArn);
        } catch (error) {
          console.error('Error stopping existing task:', error);
        }
      }

      // 3. Create new service
      const subdomain = `project-${projectId}.${this.domainName}`;
      const serviceResult = await this.createOrUpdateService(projectId, subdomain, 3000);

      // 4. Update project status
      await this.updateProjectStatus(projectId, 'MIGRATED');

      return serviceResult;
    } catch (error) {
      console.error('Error migrating project to service:', error);
      throw error;
    }
  }

  /**
   * Batch migrate multiple projects to service-based approach
   */
  async batchMigrateProjects(projectIds: string[]): Promise<{
    success: string[];
    failed: string[];
    errors: Record<string, string>;
  }> {
    const result = {
      success: [] as string[],
      failed: [] as string[],
      errors: {} as Record<string, string>,
    };

    for (const projectId of projectIds) {
      try {
        await this.migrateProjectToService(projectId);
        result.success.push(projectId);
      } catch (error) {
        result.failed.push(projectId);
        result.errors[projectId] = error instanceof Error ? error.message : 'Unknown error';
      }
    }

    return result;
  }

  /**
   * Get migration status for all projects
   */
  async getMigrationStatus(): Promise<{
    total: number;
    migrated: number;
    pending: number;
    failed: number;
    projects: Array<{
      id: string;
      status: 'migrated' | 'pending' | 'failed';
      taskArn?: string;
      serviceName?: string;
      publicUrl?: string;
    }>;
  }> {
    const projects = await this.prisma.project.findMany({
      select: {
        id: true,
        taskArn: true,
        deploymentStatus: true,
        publicUrl: true,
      },
    });

    const migrationStatus = projects.map(project => {
      const isMigrated = project.taskArn?.includes('service');
      const status: 'migrated' | 'pending' | 'failed' = isMigrated ? 'migrated' : 'pending';

      return {
        id: project.id,
        status,
        taskArn: project.taskArn,
        serviceName: isMigrated ? `project-${project.id}` : undefined,
        publicUrl: project.publicUrl,
      };
    });

    return {
      total: projects.length,
      migrated: migrationStatus.filter(p => p.status === 'migrated').length,
      pending: migrationStatus.filter(p => p.status === 'pending').length,
      failed: 0, // Failed migrations are handled separately
      projects: migrationStatus,
    };
  }

  /**
   * Rollback project from service to direct task approach
   */
  async rollbackProjectToDirectTask(projectId: string): Promise<ECSContainerResult> {
    try {
      // 1. Get existing project
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: {
          id: true,
          taskArn: true,
          template: true,
          prompt: true,
          userId: true,
        },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      // 2. Delete service if exists
      const serviceName = `project-${projectId}`;
      try {
        const deleteCommand = new DeleteServiceCommand({
          cluster: this.clusterName,
          service: serviceName,
          force: true,
        });
        await this.ecsClient.send(deleteCommand);
      } catch (error) {
        console.error('Error deleting service:', error);
      }

      // 3. Create direct task
      const config: ECSContainerConfig = {
        projectId,
        userId: project.userId,
        templateName: project.template,
        prompt: project.prompt,
      };

      const taskResult = await this.createContainer(config);

      // 4. Update project status
      await this.updateProjectStatus(projectId, 'ROLLED_BACK');

      return taskResult;
    } catch (error) {
      console.error('Error rolling back project to direct task:', error);
      throw error;
    }
  }

  /**
   * Health check for the optimized infrastructure
   */
  async checkOptimizedInfrastructureHealth(): Promise<{
    healthy: boolean;
    checks: {
      vpc: boolean;
      subnets: boolean;
      alb: boolean;
      listener: boolean;
      route53: boolean;
      ecs: boolean;
    };
    errors: string[];
  }> {
    const health = {
      healthy: true,
      checks: {
        vpc: false,
        subnets: false,
        alb: false,
        listener: false,
        route53: false,
        ecs: false,
      },
      errors: [] as string[],
    };

    try {
      // Check ECS cluster
      try {
        const clusterCommand = new DescribeServicesCommand({
          cluster: this.clusterName,
          services: [],
        });
        await this.ecsClient.send(clusterCommand);
        health.checks.ecs = true;
      } catch (error) {
        health.errors.push(`ECS cluster check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
        health.healthy = false;
      }

      // Check ALB
      if (this.albArn) {
        try {
          const albCommand = new DescribeTargetGroupsCommand({});
          await this.elbv2Client.send(albCommand);
          health.checks.alb = true;
        } catch (error) {
          health.errors.push(`ALB check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
          health.healthy = false;
        }
      }

      // Check Route 53
      if (this.hostedZoneId) {
        try {
          const route53Command = new ListResourceRecordSetsCommand({
            HostedZoneId: this.hostedZoneId,
            MaxItems: 1,
          });
          await this.route53Client.send(route53Command);
          health.checks.route53 = true;
        } catch (error) {
          health.errors.push(`Route 53 check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
          health.healthy = false;
        }
      }

      // Check if required configuration is present
      if (this.subnetId && this.securityGroupId) {
        health.checks.subnets = true;
      } else {
        health.errors.push('Subnet or security group configuration missing');
        health.healthy = false;
      }

      if (this.albArn && this.listenerArn) {
        health.checks.listener = true;
      } else {
        health.errors.push('ALB or listener configuration missing');
        health.healthy = false;
      }

    } catch (error) {
      health.healthy = false;
      health.errors.push(`Health check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    return health;
  }
}
