# Enhanced Architecture Implementation Guide

## Overview

This guide outlines how to evolve your current ECS + Fargate implementation toward the enhanced architecture vision you've described. Your current implementation is already solid - we'll build upon it to add the advanced features you want.

## Current State Analysis

### ✅ What You're Already Doing Right

1. **ECS + Fargate**: Using `launchType: 'FARGATE'` correctly
2. **Isolated Environments**: Each project gets unique `PROJECT_ID` and container
3. **Environment Variables**: Properly passing via `containerOverrides`
4. **Subdomain Routing**: `project-{id}.prettyai.dev` implementation
5. **Hybrid Approach**: Task → Service migration strategy
6. **Docker Setup**: Clean Dockerfile with health checks

### 🎯 What Your Vision Adds

1. **Fargate Spot Integration**: Cost optimization for free tier users
2. **Tier-Based Resource Allocation**: Free/Pro/Enterprise scaling
3. **Idle Task Cleanup**: Automatic termination to save costs
4. **Enhanced Monitoring**: CloudWatch integration

## Implementation Strategy

### Phase 1: Enhanced Task Definitions

#### 1.1 Tier-Based Resource Allocation

Create a new method in `src/ecs/ecs.service.ts`:

```typescript
async createEnhancedProject(config: EnhancedProjectConfig): Promise<ECSContainerResult> {
  // 1. Determine resources based on user tier
  const resources = this.getTierResources(config.userTier || 'free');

  // 2. Launch with Fargate Spot for cost optimization
  const result = await this.runTaskWithSpot(config, resources);

  // 3. Set up idle monitoring
  await this.setupIdleMonitoring(config.projectId, config.userTier);

  return result;
}
```

#### 1.2 Resource Allocation by Tier

```typescript
private getTierResources(tier: 'free' | 'pro' | 'enterprise') {
  return {
    free: {
      cpu: '256',
      memory: '512',
      maxIdleMinutes: 30,
      spotEnabled: true
    },
    pro: {
      cpu: '512',
      memory: '1024',
      maxIdleMinutes: 120,
      spotEnabled: false
    },
    enterprise: {
      cpu: '1024',
      memory: '2048',
      maxIdleMinutes: 480,
      spotEnabled: false
    }
  }[tier];
}
```

### Phase 2: Fargate Spot Integration

#### 2.1 Enhanced Task Launch with Spot

```typescript
private async runTaskWithSpot(config: any, resources: any) {
  const command = new RunTaskCommand({
    cluster: this.clusterName,
    taskDefinition: this.taskDefinitionArn, // Use existing task definition
    launchType: 'FARGATE',
    capacityProviderStrategy: resources.spotEnabled ? [
      { capacityProvider: 'FARGATE_SPOT', weight: 1 },
      { capacityProvider: 'FARGATE', weight: 0 }
    ] : [
      { capacityProvider: 'FARGATE', weight: 1 }
    ],
    networkConfiguration: {
      awsvpcConfiguration: {
        subnets: [this.subnetId],
        securityGroups: [this.securityGroupId],
        assignPublicIp: 'DISABLED' // Use ALB for public access
      }
    },
    overrides: {
      containerOverrides: [
        {
          name: 'project-container', // Your existing container name
          cpu: parseInt(resources.cpu),
          memory: parseInt(resources.memory),
          environment: [
            { name: 'PROJECT_ID', value: config.projectId },
            { name: 'USER_ID', value: config.userId },
            { name: 'PROMPT', value: config.prompt },
            { name: 'TEMPLATE_S3_BUCKET', value: this.configService.get('aws.templateS3Bucket') },
            { name: 'TEMPLATE_S3_KEY', value: this.configService.get('aws.templateS3Key') },
            { name: 'CLI_TOOL_S3_BUCKET', value: this.configService.get('aws.cliToolS3Bucket') },
            { name: 'CLI_TOOL_S3_KEY', value: this.configService.get('aws.cliToolS3Key') },
            { name: 'GITHUB_TOKEN', value: this.configService.get('github.token') },
            { name: 'ANTHROPIC_API_KEY', value: this.configService.get('anthropic.apiKey') },
            { name: 'BACKEND_URL', value: this.configService.get('aws.backendUrl') },
            { name: 'AWS_REGION', value: this.configService.get('aws.region') },
            { name: 'USER_TIER', value: config.userTier || 'free' }
          ]
        }
      ]
    },
    tags: [
      { key: 'ProjectId', value: config.projectId },
      { key: 'UserId', value: config.userId },
      { key: 'Type', value: 'user-project' },
      { key: 'Tier', value: config.userTier || 'free' }
    ]
  });

  const result = await this.ecsClient.send(command);
  return {
    taskArn: result.tasks?.[0]?.taskArn,
    clusterName: this.clusterName,
    status: 'PENDING',
    publicUrl: `https://project-${config.projectId}.prettyai.dev`
  };
}
```

### Phase 3: Idle Task Management

#### 3.1 Idle Detection Setup

```typescript
async setupIdleMonitoring(projectId: string, userTier: string): Promise<void> {
  const resources = this.getTierResources(userTier);
  const maxIdleMinutes = resources.maxIdleMinutes;

  // Create CloudWatch Events rule for idle detection
  // This would trigger a Lambda function that calls stopIdleProject()

  console.log(`Monitoring project ${projectId} - max idle: ${maxIdleMinutes} minutes`);
}
```

#### 3.2 Idle Project Cleanup

```typescript
async stopIdleProject(projectId: string): Promise<void> {
  try {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId }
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
```

### Phase 4: Enhanced Project Service

#### 4.1 Updated Project Creation

Modify `src/projects/projects.service.ts`:

```typescript
async createProject(userId: string, data: CreateProjectInput): Promise<CreateProjectResult> {
  // 1. Create project record
  const project = await this.prisma.project.create({
    data: {
      userId,
      name: data.name,
      prompt: data.prompt,
      template: data.template || 'vite-react-ts',
      deploymentStatus: 'INITIALIZING',
      aiModel: 'claude-4-sonnet',
      description: data.prompt,
      userTier: data.userTier || 'free' // Add user tier
    }
  });

  // 2. Generate subdomain
  const subdomain = `project-${project.id}.prettyai.dev`;

  // 3. Use enhanced container creation
  const containerResult = await this.ecsService.createEnhancedProject({
    projectId: project.id,
    userId: project.userId,
    templateName: project.template,
    prompt: project.prompt,
    port: 3000,
    userTier: project.userTier
  });

  // 4. Update project with container info
  await this.prisma.project.update({
    where: { id: project.id },
    data: {
      taskArn: containerResult.taskArn,
      clusterName: containerResult.clusterName,
      deploymentStatus: containerResult.status,
      publicUrl: containerResult.publicUrl
    }
  });

  return {
    project: {
      ...project,
      taskArn: containerResult.taskArn,
      clusterName: containerResult.clusterName,
      publicUrl: containerResult.publicUrl
    },
    taskArn: containerResult.taskArn,
    clusterName: containerResult.clusterName,
    status: containerResult.status,
    publicUrl: containerResult.publicUrl
  };
}
```

### Phase 5: Database Schema Updates

#### 5.1 Add User Tier Support

Update `prisma/schema.prisma`:

```prisma
model Project {
  id                String   @id @default(cuid())
  userId            String
  name              String
  prompt            String
  template          String   @default("vite-react-ts")
  deploymentStatus  String   @default("INITIALIZING")
  aiModel           String   @default("claude-4-sonnet")
  description       String?
  taskArn           String?
  clusterName       String?
  publicUrl         String?
  userTier          String   @default("free") // Add this field
  maxIdleMinutes    Int      @default(30) // Add this field
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  user              User     @relation(fields: [userId], references: [id])
  modifications     ProjectModification[]
}
```

### Phase 6: Configuration Updates

#### 6.1 Enhanced Environment Variables

Update `src/config/configuration.ts`:

```typescript
export default () => ({
  aws: {
    // ... existing config
    useFargateSpot: process.env.AWS_USE_FARGATE_SPOT === 'true',
    enableIdleCleanup: process.env.AWS_ENABLE_IDLE_CLEANUP === 'true',
  },
  tiers: {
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
  },
});
```

## Cost Optimization Benefits

### 1. Fargate Spot Savings

- **Free Tier**: 70% cost reduction with Fargate Spot
- **Pro/Enterprise**: On-demand Fargate for reliability

### 2. Idle Task Cleanup

- **Free Tier**: Stop after 30 minutes idle
- **Pro**: Stop after 2 hours idle
- **Enterprise**: Stop after 8 hours idle

### 3. Resource Allocation

- **Free**: 0.25 vCPU, 0.5 GB RAM
- **Pro**: 0.5 vCPU, 1 GB RAM
- **Enterprise**: 1 vCPU, 2 GB RAM

### 4. Estimated Monthly Costs (1,000 users)

| Tier       | Users     | Hours/Day | Monthly Cost |
| ---------- | --------- | --------- | ------------ |
| Free       | 800       | 2         | $392         |
| Pro        | 150       | 4         | $1,176       |
| Enterprise | 50        | 8         | $1,568       |
| **Total**  | **1,000** | -         | **$3,136**   |

_With Fargate Spot and idle cleanup, actual costs could be 40-60% lower._

## Migration Strategy

### 1. Gradual Rollout

1. **Week 1**: Deploy enhanced methods alongside existing ones
2. **Week 2**: Migrate 10% of new projects to enhanced approach
3. **Week 3**: Migrate 50% of new projects
4. **Week 4**: Full rollout for new projects
5. **Week 5-8**: Gradual migration of existing projects

### 2. Feature Flags

```typescript
// Use existing feature flag system
const useEnhancedArchitecture =
  this.configService.get('aws.useEnhancedArchitecture') === 'true';

if (useEnhancedArchitecture) {
  return this.createEnhancedProject(config);
} else {
  return this.createContainerHybrid(config);
}
```

### 3. Monitoring & Rollback

- Monitor cost savings and performance
- Track user satisfaction and error rates
- Maintain rollback capability to previous approach

## Next Steps

1. **Implement Enhanced Methods**: Add the new methods to `ecs.service.ts`
2. **Update Database Schema**: Add user tier field
3. **Test with Small Scale**: Deploy to staging with limited users
4. **Monitor & Optimize**: Track performance and costs
5. **Gradual Migration**: Move existing projects to new architecture

Your vision is excellent and builds perfectly on your current solid foundation. The enhanced architecture will provide better cost optimization and scalability while maintaining the simplicity that makes your platform great for non-technical users.
