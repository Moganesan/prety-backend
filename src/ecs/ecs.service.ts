import { Injectable, Inject, forwardRef } from '@nestjs/common';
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
} from '@aws-sdk/client-route-53';
import {
  S3Client,
  PutObjectCommand,
} from '@aws-sdk/client-s3';

import axios from 'axios';
import { exec as cpExec } from 'child_process';
import { promisify } from 'util';

import { PrismaService } from '../prisma/prisma.service';
import { TemplatesService } from '../templates/templates.service';
import { PaymentsService } from '@/payments/payments.service';
import {
  ECSContainerConfig,
  ECSContainerResult,
  ProjectDeploymentStatus,
} from './entities/ecs-container.entity';
import { ProjectModification } from './entities/project-modification.entity';
import { AIResponseType, Project, ProjectStatus } from '@prisma/client';
import { LLMResponseDto } from './dto/llm-response.dto';

@Injectable()
export class ECSService {
  private execPromise = promisify(cpExec);
  private ecsClient: ECSClient;
  private route53Client: Route53Client;
  private s3Client: S3Client;
  private clusterName: string;
  private taskDefinitionArn: string;
  private oldProjectTaskDefinitionArn: string;
  private subnetId: string;
  private securityGroupId: string;
  private hostedZoneId: string;
  private domainName: string;
  // Prevent concurrent duplicate modifications per project within this instance
  private projectModificationLocks: Set<string> = new Set();

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
    private templatesService: TemplatesService,
    private paymentsService: PaymentsService,
    @Inject(forwardRef(() => 'ChatGateway')) private chatGateway?: any,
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

    this.s3Client = new S3Client({
      region: this.configService.get('aws.region'),
      credentials: {
        accessKeyId: this.configService.get('aws.accessKeyId'),
        secretAccessKey: this.configService.get('aws.secretAccessKey'),
      },
    });

    this.clusterName = this.configService.get('aws.ecsClusterName');
    this.taskDefinitionArn = this.configService.get('aws.ecsTaskDefinitionArn');
    this.oldProjectTaskDefinitionArn = this.configService.get('aws.ecsOldProjectTaskDefinitionArn');
    this.subnetId = this.configService.get('aws.subnetId');
    this.securityGroupId = this.configService.get('aws.securityGroupId');
    this.hostedZoneId = this.configService.get('aws.hostedZoneId');
    this.domainName =
      this.configService.get('aws.domainName') || 'prettyai.dev';
  }

  /**
   * Create a new project container with Route 53 domain assignment
   */
  async createContainer(
    config: ECSContainerConfig,
  ): Promise<ECSContainerResult> {
    try {
      // 1. Update project status to initializing
      // Status will be managed by AWS ECS - no need to update database

      // 2. Launch ECS task (uses existing task definition with EFS)
      const taskResult = await this.runECSTask(config);

      // 3. Update project with task information
      const subdomain = `project-${config.projectId}.${this.domainName}`;
      await this.updateProjectWithTask(config.projectId, taskResult.taskArn);
      // Status will be managed by AWS ECS - no need to update database

      return {
        ...taskResult,
        publicUrl: undefined, // You will implement your own approach
      };
    } catch (error) {
      console.error('Error creating ECS container:', error);

      // Update project status to failed
      // Status will be managed by AWS ECS - no need to update database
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
        },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      // 2. Idempotency guard: skip if a modification is already in progress in this instance
      if (this.projectModificationLocks.has(projectId)) {
        console.log(`⚠️ Modification already in progress for project ${projectId}, skipping duplicate call`);
        return {
          taskArn: project.taskArn || '',
          clusterName: this.clusterName,
          status: 'UNKNOWN' as ProjectStatus,
          publicUrl: undefined,
        };
      }
      this.projectModificationLocks.add(projectId);

      // 3. Update project status
      // Status will be managed by AWS ECS - no need to update database

      // 4. Check if we have a running container with existing project
      const hasRunningProject = await this.checkRunningProjectSetup(
        projectId,
        project.taskArn,
      );

      if (hasRunningProject) {
        // 5. Modify existing project in running container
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
        // 6. Create new container with new project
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
      // Status will be managed by AWS ECS - no need to update database
      throw error;
    } finally {
      // Release idempotency lock
      this.projectModificationLocks.delete(projectId);
    }
  }

  /**
   * Get container status
   */
  async getContainerStatus(projectId: string): Promise<ProjectDeploymentStatus | null> {
    try {
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { taskArn: true, publicUrl: true },
      });

      if (!project?.taskArn) {
        return null;
      }

      const taskStatus = await this.getTaskStatus(project.taskArn);

      return {
        projectId,
        taskArn: project.taskArn,
        status: taskStatus.status,
        publicUrl: project.publicUrl,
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
      // Status will be managed by AWS ECS - no need to update database
    } catch (error) {
      console.error('Error stopping container:', error);
      throw error;
    }
  }

  /**
   * List all active containers
   */
  async listActiveContainers(): Promise<ProjectDeploymentStatus[]> {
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
        publicUrl: undefined, // You will implement your own approach
        lastUpdated: new Date(),
      }));
    } catch (error) {
      console.error('Error listing active containers:', error);
      return [];
    }
  }

  /**
   * Restart a container by creating a new ECS task
   */
  async restartContainer(projectId: string): Promise<ECSContainerResult> {
    try {
      // 1. Get existing project with all necessary info
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: {
          taskArn: true,
          userId: true,
          template: true,
          prompt: true,
        },
      });

      if (!project) {
        throw new Error('Project not found');
      }

      // 2. Status will be managed by AWS ECS - no need to update database

      console.log(`🔄 Restarting stopped container by creating new task for project: ${projectId}`);
      console.log(`   Old taskArn: ${project.taskArn} (stopped)`);

      // 3. Create new container configuration
      const config: ECSContainerConfig = {
        projectId,
        userId: project.userId,
        templateName: project.template,
        prompt: project.prompt,
      };

      // 4. Launch new ECS task using old-project image (this creates a completely new container)
      const taskResult = await this.runOldProjectECSTask(config);

      // 5. Update project with new task information
      await this.updateProjectWithTask(projectId, taskResult.taskArn);
      // Status will be managed by AWS ECS - no need to update database

      console.log(`✅ Successfully created new container: ${taskResult.taskArn}`);
      return taskResult;
    } catch (error) {
      console.error('Error restarting container:', error);
      // Status will be managed by AWS ECS - no need to update database
      throw error;
    }
  }

  /**
   * Run ECS task for existing projects with old-project image
   */
  private async runOldProjectECSTask(
    config: ECSContainerConfig,
  ): Promise<ECSContainerResult> {
    const command = new RunTaskCommand({
      cluster: this.clusterName,
      taskDefinition: this.oldProjectTaskDefinitionArn, // Use old-project task definition
      enableExecuteCommand: true, // Enable execute command for container interactions
      capacityProviderStrategy: [
        { capacityProvider: 'FARGATE_SPOT', weight: 1 }, // Use Spot for cost optimization
        { capacityProvider: 'FARGATE', weight: 0 },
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
                name: 'HOSTED_ZONE_ID',
                value: this.hostedZoneId,
              },
              {
                name: 'LETSENCRYPT_EMAIL',
                value:
                  this.configService.get('letsencrypt.email') ||
                  'admin@prettyai.dev',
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
                name: 'PROJECT_ID',
                value: config.projectId,
              },
              {
                name: 'USER_ID',
                value: config.userId,
              },
              {
                name: 'BACKEND_URL',
                value: this.configService.get('backend.url'),
              },
              {
                name: 'AWS_REGION',
                value: this.configService.get('aws.region'),
              },
              {
                name: 'DOMAIN_NAME',
                value: `project-${config.projectId}.${this.domainName}`,
              },
              {
                name: "DEMO_AI",
                value: process.env.NODE_ENV === 'production' ? 'false' : 'true'
              }
              // Note: No TEMPLATE_S3_BUCKET, CLI_TOOL_S3_BUCKET, PROMPT, etc. 
              // since we're using existing project files from EFS
            ],
            memory: parseInt(config.memory || '3072'),
            cpu: parseInt(config.cpu || '1024'),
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
          value: 'old-project-container',
        },
        {
          key: 'ContainerType',
          value: 'existing-project-restart',
        },
      ],
    });

    const response = await this.ecsClient.send(command);

    const task = response.tasks?.[0];

    if (!task?.taskArn) {
      throw new Error('Failed to launch ECS task for existing project');
    }

    // Get the actual status from the ECS response
    const actualStatus = task.lastStatus || 'PENDING';

    return {
      taskArn: task.taskArn,
      clusterName: this.clusterName,
      status: actualStatus as ProjectStatus,
      publicUrl: undefined, // You will implement your own approach
    };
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

    const command = new RunTaskCommand({
      cluster: this.clusterName,
      taskDefinition: this.taskDefinitionArn,
      enableExecuteCommand: true, // Enable execute command for container interactions
      capacityProviderStrategy: [
        { capacityProvider: 'FARGATE_SPOT', weight: 1 }, // Use Spot for cost optimization
        { capacityProvider: 'FARGATE', weight: 0 },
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
                name: 'HOSTED_ZONE_ID',
                value: this.hostedZoneId,
              },
              {
                name: 'LETSENCRYPT_EMAIL',
                value:
                  this.configService.get('letsencrypt.email') ||
                  'admin@prettyai.dev',
              },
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
              {
                name: 'DOMAIN_NAME',
                value: `project-${config.projectId}.${this.domainName}`,
              },
              {
                name: "DEMO_AI",
                value: process.env.NODE_ENV === 'production' ? 'false' : 'true'
              }
            ],
            memory: parseInt(config.memory || '3072'),
            cpu: parseInt(config.cpu || '1024'),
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
      status: actualStatus as ProjectStatus,
      publicUrl: undefined, // You will implement your own approach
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
      return {
        taskArn: taskArn,
        clusterName: this.clusterName,
        status: 'STOPPED',
        publicUrl: undefined,
        logs: undefined,
      }
    }

    return {
      taskArn: task.taskArn!,
      clusterName: this.clusterName,
      status: task.lastStatus as any,
      publicUrl: undefined, // You will implement your own approach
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
   * Execute a shell command inside the running container using AWS ECS Exec (via AWS CLI).
   * Note: Requires AWS CLI v2 and Session Manager plugin installed on the host running this code.
   */
  async executeCommandInContainer(
    projectId: string,
    shellCommand: string,
  ): Promise<{ stdout: string; stderr: string }> {
    // 1) Resolve taskArn for the project
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { taskArn: true },
    });
    if (!project?.taskArn) {
      throw new Error('No active taskArn found for project');
    }

    // 2) Ensure task is RUNNING
    const taskStatus = await this.getTaskStatus(project.taskArn);
    if (taskStatus.status !== 'RUNNING') {
      throw new Error(`Task is not RUNNING (status: ${taskStatus.status})`);
    }

    // 3) Build AWS CLI execute-command invocation
    const region = this.configService.get('aws.region');
    const cluster = this.clusterName;
    const containerName = 'vite-react-ts';

    // Escape single quotes for safe embedding inside single-quoted shell
    const escaped = shellCommand.replace(/'/g, `'"'"'`);
    const fullShell = `/bin/sh -lc '${escaped}'`;

    // Escape for embedding inside a double-quoted CLI argument
    const fullShellForCli = fullShell.replace(/(["\\\$`])/g, '\\$1');

    const cliCmd = `aws ecs execute-command --region ${region} --cluster ${cluster} --task ${project.taskArn} --container ${containerName} --interactive --command "${fullShellForCli}"`;

    try {
      const { stdout, stderr } = await this.execPromise(cliCmd, {
        maxBuffer: 10 * 1024 * 1024,
      });
      return { stdout, stderr };
    } catch (error: any) {
      // Surface both message and any partial output, if available
      const stdout = error?.stdout || '';
      const stderr = error?.stderr || error?.message || '';
      throw new Error(`ECS Exec failed. Stderr: ${stderr}\nStdout: ${stdout}`);
    }
  }

  /**
   * Create an ECS Exec session using AWS SDK (no CLI), returning the SSM stream URL and token.
   * The caller (client) can connect to the WebSocket using the Session Manager protocol.
   */
  async createExecSession(
    projectId: string,
    containerName: string = 'vite-react-ts',
  ): Promise<{ streamUrl: string; tokenValue: string; sessionId: string; clusterName: string; taskArn: string; containerName: string; }> {
    // Resolve task
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { taskArn: true },
    });
    if (!project?.taskArn) {
      throw new Error('No active taskArn found for project');
    }

    // Ensure task is RUNNING
    const taskStatus = await this.getTaskStatus(project.taskArn);
    if (taskStatus.status !== 'RUNNING') {
      throw new Error(`Task is not RUNNING (status: ${taskStatus.status})`);
    }

    // Use the AWS SDK to request an execute command session
    const execCommand = new ExecuteCommandCommand({
      cluster: this.clusterName,
      task: project.taskArn,
      container: containerName,
      command: '/bin/sh',
      interactive: true,
    });
    const resp = await this.ecsClient.send(execCommand);

    if (!resp.session || !resp.session.streamUrl || !resp.session.tokenValue || !resp.session.sessionId) {
      throw new Error('Failed to create ECS Exec session');
    }

    return {
      streamUrl: resp.session.streamUrl,
      tokenValue: resp.session.tokenValue,
      sessionId: resp.session.sessionId,
      clusterName: this.clusterName,
      taskArn: project.taskArn,
      containerName,
    };
  }
  /**
   * Update project with task information (without status)
   */
  private async updateProjectWithTask(
    projectId: string,
    taskArn: string,
    publicUrl?: string,
    previewUrl?: string,
  ): Promise<void> {
    await this.prisma.project.update({
      where: { id: projectId },
      data: {
        taskArn,
        clusterName: this.clusterName,
        publicUrl: publicUrl === undefined ? null : publicUrl,  // ✅ Explicitly handle null
        previewUrl: previewUrl === undefined ? null : previewUrl, // ✅ Explicitly handle null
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

      if (taskStatus.status !== 'RUNNING') {
        throw new Error(
          `Task is not ready for execute commands. Current status: ${taskStatus.status}. Please wait for the container to be fully running.`,
        );
      }

      // 3. Trigger modification via container IDE API instead of ECS Exec
      console.log(
        `🔄 Triggering IDE API command in existing container for project ${projectId}`,
      );

      // Fetch latest publicUrl for this project (set by container-ready webhook)
      const projectRecord = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { publicUrl: true },
      });

      const baseUrl = projectRecord?.publicUrl?.replace(/\/$/, '');
      if (!baseUrl) {
        throw new Error(
          'Project publicUrl not available. Ensure container-ready webhook has updated the project with a reachable publicUrl.',
        );
      }

      const apiUrl = `${baseUrl}/api/ide/command/run`;
      const escapedPrompt = modificationPrompt.replace(/"/g, '\\"');
      const commandToRun = `npx --prefix /app/cli-tool pretty run "${escapedPrompt}" && npm run build`;

      console.log(`🛰️ Calling IDE API: POST ${apiUrl}`);
      const apiResponse = await axios.post(
        apiUrl,
        {
          command: commandToRun,
          cwd: '',
        },
        {
          timeout: 120000,
        },
      );

      if (!apiResponse.data?.success) {
        const errMsg = apiResponse.data?.error || 'Unknown IDE API error';
        console.error('❌ IDE API command failed:', errMsg, apiResponse.data);
        throw new Error(`IDE API command failed: ${errMsg}`);
      }

      console.log('✅ IDE API command executed');
      if (apiResponse.data.stdout) {
        console.log('📤 IDE stdout:', apiResponse.data.stdout.substring(0, 2000));
      }
      if (apiResponse.data.stderr) {
        console.log('📥 IDE stderr:', apiResponse.data.stderr.substring(0, 2000));
      }

      // 4. Update project status to RUNNING
      // Status will be managed by AWS ECS - no need to update database

      // 5. Return the existing container info
      return {
        taskArn,
        clusterName: this.clusterName,
        status: ProjectStatus.RUNNING,
        publicUrl: undefined, // You will implement your own approach
      };
    } catch (error) {
      console.error('Error modifying existing container:', error);
      // Status will be managed by AWS ECS - no need to update database
      throw error;
    }
  }

  /**
   * Restart stopped container
   * @deprecated This method is flawed - it tries to execute commands on a stopped container,
   * which will always fail. Use restartContainer() instead, which creates a new task.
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
      let restartCommand = `/bin/bash -c "cd /app/project/template && npm run dev -- --host 0.0.0.0 --port 3000 &"`;

      // 3. If modification is provided, include it in the command
      if (modificationPrompt) {
        restartCommand = `/bin/bash -c "cd /app/project/template && npx --prefix /app/cli-tool pretty run '${modificationPrompt}' && npm run build && npm run dev -- --host 0.0.0.0 --port 3000 &"`;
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
        interactive: true,
      });

      await this.ecsClient.send(command);

      // 5. Update project status to RUNNING
      // Status will be managed by AWS ECS - no need to update database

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
      // Status will be managed by AWS ECS - no need to update database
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
          status: ProjectStatus.PENDING,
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
   * Delete Route 53 DNS record for project
   */
  async deleteDNSRecord(subdomain: string): Promise<void> {
    try {
      const command = new ChangeResourceRecordSetsCommand({
        HostedZoneId: this.hostedZoneId,
        ChangeBatch: {
          Changes: [
            {
              Action: 'DELETE',
              ResourceRecordSet: {
                Name: subdomain,
                Type: 'A',
                TTL: 300,
                ResourceRecords: [
                  {
                    Value: '0.0.0.0', // Placeholder for deletion
                  },
                ],
              },
            },
          ],
        },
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
      free: {
        cpu: '256',
        memory: '512',
        maxIdleMinutes: 30,
        spotEnabled: true,
      },
      pro: {
        cpu: '512',
        memory: '1024',
        maxIdleMinutes: 120,
        spotEnabled: false,
      },
      enterprise: {
        cpu: '1024',
        memory: '2048',
        maxIdleMinutes: 480,
        spotEnabled: false,
      },
    };
    return allocations[userTier] || allocations.free;
  }

  /**
   * Setup idle monitoring for project
   */
  async setupIdleMonitoring(
    projectId: string,
    userTier: string,
  ): Promise<void> {
    const maxIdleMinutes = this.getTierResources(userTier).maxIdleMinutes;

    // Schedule idle cleanup using CloudWatch Events
    // This would integrate with your existing monitoring system
    console.log(
      `Setting up idle monitoring for project ${projectId} - max idle: ${maxIdleMinutes} minutes`,
    );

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
        // Status will be managed by AWS ECS - no need to update database
        console.log(`Stopped idle project: ${projectId}`);
      }
    } catch (error) {
      console.error(`Error stopping idle project ${projectId}:`, error);
    }
  }

  /**
   * Get public IP from ECS task metadata (fallback method)
   */
  async getPublicIpFromTask(taskArn: string): Promise<string | null> {
    try {
      const taskStatus = await this.getTaskStatus(taskArn);

      // Try to extract public IP from task metadata
      if (taskStatus.publicUrl) {
        const ipMatch = taskStatus.publicUrl.match(/http:\/\/([^:]+)/);
        if (ipMatch) {
          return ipMatch[1];
        }
      }

      return null;
    } catch (error) {
      console.error('Error getting public IP from task:', error);
      return null;
    }
  }

  /**
   * Handle webhook notification when container is ready
   */
  async handleContainerReady(webhookData: {
    projectId: string;
    userId: string;
    publicIp?: string | null;
    publicUrl?: string | null;
    previewUrl?: string | null;
    status: string;
    timestamp: string;
  }): Promise<{
    success: boolean;
    dnsCreated: boolean;
    sslCreated: boolean;
    message: string;
  }> {
    try {
      console.log('📡 Received container ready webhook:', webhookData);

      // Validate the webhook data
      if (!webhookData.projectId) {
        throw new Error('Invalid webhook data: missing projectId');
      }

      // Update project with container information (status managed by AWS ECS)
      const updateData: Partial<Project> = {
        updatedAt: new Date(),
      };

      // Add public URL if available
      if (webhookData.publicUrl && webhookData.publicUrl !== "") {
        const normalizedPublicUrl = webhookData.publicUrl.replace(/\/$/, '');
        updateData.publicUrl = normalizedPublicUrl;
      }

      // Add preview URL if available
      if (webhookData.previewUrl && webhookData.previewUrl !== "") {
        const normalizedPreviewUrl = webhookData.previewUrl.replace(/\/$/, '');
        updateData.previewUrl = normalizedPreviewUrl;
      }


      await this.prisma.project.update({
        where: { id: webhookData.projectId },
        data: updateData,
      });

      return {
        success: true,
        dnsCreated: false,
        sslCreated: false,
        message: webhookData.publicIp
          ? `Project updated successfully. Public IP: ${webhookData.publicIp} - DNS record will be created manually later`
          : `Project updated successfully but no public IP available`,
      };
    } catch (error) {
      return {
        success: false,
        dnsCreated: false,
        sslCreated: false,
        message: `Webhook processing failed: ${error.message}`,
      };
    }
  }

  /**
   * Handle LLM response from project container
   */
  async handleLLMResponse(llmResponseData: LLMResponseDto): Promise<{
    success: boolean;
    aiGenerationId: string;
    message: string;
  }> {
    try {
      console.log('🤖 Received LLM response:', {
        projectId: llmResponseData.projectId,
        model: llmResponseData.model,
      });

      // Create AI generation record
      const aiGeneration = await this.prisma.aIGeneration.create({
        data: {
          response: llmResponseData.response,
          stopReason: llmResponseData.stopReason,
          model: llmResponseData.model,
          projectId: llmResponseData.projectId,
          userId: llmResponseData.userId,
          inputTokens: llmResponseData.inputTokens,
          outputTokens: llmResponseData.outputTokens,
          cost: llmResponseData.cost,
          responseType: llmResponseData.responseType,
        },
      });

      // Deduct credits based on reported USD cost (fallback to token heuristic if missing)
      const reportedUsdCost = Number(llmResponseData.cost || 0);
      if (reportedUsdCost > 0) {
        await this.paymentsService.deductCreditsForUsd(llmResponseData.userId, reportedUsdCost);
      }

      console.log(`✅ Stored AI generation with ID: ${aiGeneration.id}`);

      // Notify WebSocket clients of new AI response
      if (this.chatGateway && this.chatGateway.notifyAIResponse) {
        try {
          const aiMessage = {
            id: aiGeneration.id,
            type: 'ai',
            content: typeof llmResponseData.response === 'string'
              ? llmResponseData.response
              : JSON.stringify(llmResponseData.response),
            timestamp: aiGeneration.createdAt,
            projectId: aiGeneration.projectId,
            userId: aiGeneration.userId,
            model: aiGeneration.model,
            inputTokens: aiGeneration.inputTokens,
            outputTokens: aiGeneration.outputTokens,
            cost: aiGeneration.cost,
            responseType: aiGeneration.responseType,
            stopReason: llmResponseData.stopReason,
          };

          await this.chatGateway.notifyAIResponse(aiGeneration.userId, aiMessage);
        } catch (error) {
          console.error('Error notifying WebSocket clients:', error);
        }
      }

      return {
        success: true,
        aiGenerationId: aiGeneration.id,
        message: 'LLM response stored successfully',
      };
    } catch (error) {
      console.error('Error handling LLM response:', error);
      return {
        success: false,
        aiGenerationId: '',
        message: `Failed to store LLM response: ${error.message}`,
      };
    }
  }




  /**
   * Take screenshot of project website
   */
  async takeProjectScreenshot(screenshotData: {
    projectId: string;
    userId: string;
    url: string;
  }): Promise<{
    success: boolean;
    screenshotUrl?: string;
    message: string;
  }> {
    try {
      console.log('📸 Taking screenshot for:', screenshotData.url);

      // Verify project ownership
      const project = await this.prisma.project.findFirst({
        where: {
          id: screenshotData.projectId,
          userId: screenshotData.userId
        },
      });

      if (!project) {
        throw new Error('Project not found or access denied');
      }

      // Use third-party screenshot service or implement Puppeteer
      const screenshotUrl = await this.captureScreenshot(screenshotData.url, screenshotData.projectId);

      // Update project with screenshot URL
      await this.prisma.project.update({
        where: { id: screenshotData.projectId },
        data: {
          // Add screenshotUrl field to your Project model if needed
          updatedAt: new Date(),
        },
      });

      return {
        success: true,
        screenshotUrl,
        message: 'Screenshot captured successfully',
      };
    } catch (error) {
      console.error('Error taking screenshot:', error);
      return {
        success: false,
        message: `Failed to take screenshot: ${error.message}`,
      };
    }
  }

  /**
   * Capture screenshot using external service or Puppeteer
   */
  private async captureScreenshot(url: string, projectId: string): Promise<string> {
    // Option 1: Use external screenshot service (recommended)
    const screenshotServiceUrl = `https://api.screenshotlayer.com/api/capture`;
    const params = new URLSearchParams({
      access_key: process.env.SCREENSHOT_API_KEY || '',
      url: url,
      format: 'PNG',
      width: '1280',
      height: '720',
      fullpage: '1',
    });

    try {
      const response = await fetch(`${screenshotServiceUrl}?${params}`);
      if (!response.ok) {
        throw new Error(`Screenshot service error: ${response.status}`);
      }

      // Upload to S3 and return URL
      const imageBuffer = Buffer.from(await response.arrayBuffer());
      const s3Key = `screenshots/${projectId}-${Date.now()}.png`;

      // Upload to S3 (implement your S3 upload logic here)
      const screenshotUrl = await this.uploadToS3(imageBuffer, s3Key);

      return screenshotUrl;
    } catch (error) {
      console.error('Screenshot capture failed:', error);
      throw new Error('Failed to capture screenshot');
    }
  }

  /**
   * Upload screenshot to S3
   */
  private async uploadToS3(buffer: Buffer, key: string): Promise<string> {
    try {
      const bucketName = 'pretty-website-screenshots';

      console.log(`📤 Uploading screenshot to S3: s3://${bucketName}/${key}`);

      const command = new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'image/png',
        Metadata: {
          uploadedAt: new Date().toISOString(),
          source: 'container-screenshot',
        },
      });

      await this.s3Client.send(command);

      // Return the public URL
      const region = this.configService.get('aws.region');
      const screenshotUrl = `https://${bucketName}.s3.${region}.amazonaws.com/${key}`;

      console.log(`✅ Screenshot uploaded successfully: ${screenshotUrl}`);

      return screenshotUrl;
    } catch (error) {
      console.error('❌ S3 upload failed:', error);
      throw new Error(`Failed to upload screenshot to S3: ${error.message}`);
    }
  }

  /**
   * Create Route 53 DNS record for project
   */
  private async createDNSRecord(
    subdomain: string,
    publicUrl: string,
  ): Promise<void> {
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
          Changes: [
            {
              Action: 'UPSERT',
              ResourceRecordSet: {
                Name: subdomain,
                Type: 'A',
                TTL: 300,
                ResourceRecords: [
                  {
                    Value: publicIp,
                  },
                ],
              },
            },
          ],
        },
      });

      await this.route53Client.send(command);
      console.log(`✅ Created DNS record: ${subdomain} -> ${publicIp}`);
    } catch (error) {
      console.error('Error creating DNS record:', error);
      throw error;
    }
  }

  /**
   * Get real-time project status from AWS ECS
   */
  async getProjectStatus(projectId: string): Promise<ProjectStatus> {
    try {
      const project = await this.prisma.project.findUnique({
        where: { id: projectId },
        select: { taskArn: true }
      });

      if (!project?.taskArn) {
        return ProjectStatus.PROVISIONING;
      }

      // Always get fresh status from AWS ECS
      const taskStatus = await this.getTaskStatus(project.taskArn);
      return this.mapECSTaskStatus(taskStatus.status);
    } catch (error) {
      console.error('Error getting project status from ECS:', error);
      return ProjectStatus.FAILED;
    }
  }

  /**
   * Map ECS task status to ProjectStatus enum
   */
  private mapECSTaskStatus(ecsStatus: string): ProjectStatus {
    switch (ecsStatus?.toLowerCase()) {
      case 'running':
        return ProjectStatus.RUNNING;
      case 'pending':
        return ProjectStatus.PENDING;
      case 'stopped':
        return ProjectStatus.STOPPED;
      case 'failed':
        return ProjectStatus.FAILED;
      case 'stopping':
        return ProjectStatus.STOPPED;
      case 'starting':
        return ProjectStatus.PENDING;
      default:
        return ProjectStatus.PROVISIONING;
    }
  }
}
