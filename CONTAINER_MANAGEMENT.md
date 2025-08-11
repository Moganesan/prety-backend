# Container Management & ECS Fargate Optimization Strategy

## Current Implementation Overview

Your platform uses **ECS with Fargate** to provide isolated development environments for each user project. Each project gets its own container that can be modified, restarted, and managed independently.

### Current Architecture

```
User Request → NestJS Backend → ECS Fargate Task → Project Container
                ↓
            Project Database ← Container Status Updates
```

### Current ECS Implementation

- **Launch Type**: Fargate (serverless)
- **Network**: Public subnets with `assignPublicIp: 'ENABLED'`
- **Task Management**: Direct task creation via `RunTaskCommand`
- **Public Access**: Direct public IP access per container
- **Scaling**: Manual task management

## User Interaction Flow

### 1. Project Creation

```
User → Create Project → ECS Service → Launch Fargate Task → Container Setup → GitHub Repo → Build & Deploy
```

**Current Flow:**

1. User provides project name, prompt, and template
2. Backend creates project record in database
3. ECS service launches Fargate task with project configuration
4. Container downloads template from S3, installs dependencies
5. Pretty CLI generates project based on prompt
6. Container builds project and serves it on port 3000
7. Public URL generated from container's public IP

### 2. Project Modification

```
User → Modify Project → ECS Service → Execute Command → Rebuild & Redeploy
```

**Current Flow:**

1. User provides modification prompt
2. Backend checks if container is running
3. If running: Execute modification command in existing container
4. If stopped: Create new container with updated project
5. Pretty CLI applies modifications
6. Project rebuilt and redeployed

### 3. Project Management

- **Status Monitoring**: Real-time container status via ECS API
- **Restart**: Container restart with current project state
- **Stop**: Graceful container shutdown
- **Delete**: Container cleanup and project removal

## Optimization Strategy: ECS Services + ALB + Subdomains

### Target Architecture

```
User Request → Route 53 → ALB → ECS Service → Fargate Tasks
                ↓
            prettyai.dev/subdomain → Target Group → Container
```

### 1. Replace Direct Tasks with ECS Services

**Current (Direct Tasks):**

```typescript
// Current: Direct task creation
const command = new RunTaskCommand({
  cluster: this.clusterName,
  taskDefinition: this.taskDefinitionArn,
  launchType: 'FARGATE',
  assignPublicIp: 'ENABLED', // Direct public access
  // ...
});
```

**Optimized (ECS Services):**

```typescript
// New: Service-based deployment
async createOrUpdateService(projectId: string, domain: string, port: number) {
  const serviceName = `project-${projectId}`;

  // Create or update ECS service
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
        subnets: [this.subnetId], // Private subnets
        securityGroups: [this.securityGroupId],
        assignPublicIp: 'DISABLED' // No direct public access
      }
    },
    loadBalancers: [{
      targetGroupArn: await this.getOrCreateTargetGroup(projectId, port),
      containerName: 'vite-react-ts',
      containerPort: port
    }],
    enableExecuteCommand: true
  });
}
```

### 2. Subdomain Management for prettyai.dev

**Domain Structure:**

- `project-{id}.prettyai.dev` → Individual project environments
- `api.prettyai.dev` → Backend API
- `dashboard.prettyai.dev` → User dashboard

**Implementation:**

```typescript
// Route 53 subdomain creation
async createProjectSubdomain(projectId: string, targetGroupArn: string) {
  const domainName = `project-${projectId}.prettyai.dev`;

  // Create ALB listener rule
  const rule = await this.createListenerRule(domainName, targetGroupArn);

  // Create Route 53 record
  await this.createDNSRecord(domainName, this.albDomainName);

  return domainName;
}

// ALB listener rule for host-based routing
async createListenerRule(hostHeader: string, targetGroupArn: string) {
  const command = new CreateRuleCommand({
    ListenerArn: this.listenerArn,
    Priority: this.getNextPriority(),
    Conditions: [{
      Field: 'host-header',
      Values: [hostHeader]
    }],
    Actions: [{
      Type: 'forward',
      TargetGroupArn: targetGroupArn
    }]
  });
}
```

### 3. Capacity Provider Strategy

**Mixed On-Demand + Spot:**

```typescript
capacityProviderStrategy: [
  { capacityProvider: 'FARGATE', base: 1, weight: 1 }, // Guaranteed on-demand
  { capacityProvider: 'FARGATE_SPOT', weight: 2 }, // Prefer Spot for cost
];
```

**Benefits:**

- **Cost**: 50-70% savings on non-critical workloads
- **Reliability**: Base on-demand ensures critical services stay up
- **Flexibility**: Automatic fallback between providers

### 4. Task Type Separation

**Ephemeral Build Tasks:**

```typescript
// For project modifications, builds, etc.
async runEphemeralBuild(config: BuildConfig) {
  const command = new RunTaskCommand({
    cluster: this.clusterName,
    taskDefinition: this.buildTaskDefinitionArn,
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
        name: 'build-container',
        environment: [
          { name: 'PROJECT_ID', value: config.projectId },
          { name: 'BUILD_TYPE', value: 'ephemeral' }
        ]
      }]
    }
  });

  // Auto-stop after build completion
  setTimeout(() => this.stopTask(taskArn), config.timeout || 300000);
}
```

**Persistent Hosting Services:**

```typescript
// For live project environments
async createHostingService(projectId: string, domain: string) {
  return this.createOrUpdateService(projectId, domain, 3000);
}
```

### 5. Auto-scaling and Cost Management

**Service Auto-scaling:**

```typescript
async setupServiceAutoScaling(serviceName: string) {
  // Register scalable target
  await this.registerScalableTarget(serviceName, {
    MinCapacity: 0,  // Scale to zero
    MaxCapacity: 10,
    ResourceId: `service/${this.clusterName}/${serviceName}`
  });

  // Target tracking policy
  await this.putScalingPolicy(serviceName, {
    PolicyName: 'cpu-target-tracking',
    PolicyType: 'TargetTrackingScaling',
    TargetTrackingScalingPolicyConfiguration: {
      TargetValue: 50.0,  // 50% CPU
      ScaleOutCooldown: 60,
      ScaleInCooldown: 60
    }
  });
}
```

**Idle Reaper:**

```typescript
// Stop idle projects to save costs
async stopIdleProjects() {
  const idleThreshold = 30 * 60 * 1000; // 30 minutes

  const activeProjects = await this.getActiveProjects();

  for (const project of activeProjects) {
    const lastActivity = await this.getLastActivity(project.id);
    if (Date.now() - lastActivity > idleThreshold) {
      await this.scaleServiceToZero(project.serviceName);
      await this.updateProjectStatus(project.id, 'IDLE');
    }
  }
}
```

## Implementation Phases

### Phase 1: Infrastructure Setup

1. **VPC Configuration**
   - Public subnets for ALB
   - Private subnets for ECS tasks
   - NAT Gateway for outbound internet access
   - VPC Endpoints for AWS services (reduce NAT costs)

2. **ALB Setup**
   - Application Load Balancer in public subnets
   - HTTPS listener with ACM certificate
   - Default target group for health checks

3. **ECS Cluster Updates**
   - Add capacity providers (FARGATE, FARGATE_SPOT)
   - Update cluster default strategy

### Phase 2: Service Migration

1. **ECS Service Creation**
   - Convert existing projects to services
   - Implement target group management
   - Add load balancer integration

2. **Subdomain Management**
   - Route 53 hosted zone setup
   - Dynamic subdomain creation
   - SSL certificate management

### Phase 3: Optimization

1. **Auto-scaling Implementation**
   - Service auto-scaling policies
   - Target tracking on CPU/memory
   - Scale-to-zero for idle projects

2. **Cost Optimization**
   - Fargate Spot for non-critical workloads
   - Idle project detection and stopping
   - Resource right-sizing

## Cost Benefits

### Current vs. Optimized

- **Current**: ~$0.04048/vCPU-hour + public IP costs
- **Optimized**:
  - Fargate Spot: ~$0.02024/vCPU-hour (50% savings)
  - Scale to zero: No costs when idle
  - Shared ALB: Fixed cost vs. per-task public IPs

### Estimated Savings

- **Build tasks**: 50-70% via Fargate Spot
- **Idle projects**: 80-90% via scale-to-zero
- **Network**: Reduced egress costs via private subnets

## Security Improvements

### Current Security Model

- Direct public IP access to containers
- Basic security groups
- No WAF protection

### Optimized Security Model

- **Private subnets** for containers
- **ALB-based access** with WAF integration
- **Host-based routing** for isolation
- **IAM roles** per service
- **VPC endpoints** for AWS service access

## Monitoring and Observability

### Enhanced Monitoring

- **CloudWatch Logs** for all containers
- **ECS Exec** for debugging (already implemented)
- **Custom metrics** for project usage
- **Cost and usage alerts**

### Health Checks

- **ALB health checks** for service availability
- **Container health checks** (already in Dockerfile)
- **Custom health endpoints** for project-specific checks

## Migration Strategy

### 1. Parallel Deployment

- Deploy new infrastructure alongside existing
- Migrate projects one by one
- A/B test new vs. old approach

### 2. Gradual Rollout

- Start with new projects on new infrastructure
- Migrate existing projects during low-usage periods
- Monitor performance and costs

### 3. Rollback Plan

- Keep existing direct task approach as fallback
- Database schema supports both approaches
- Feature flags for gradual migration

## Next Steps

1. **Infrastructure as Code**: Create CDK/CloudFormation templates
2. **ALB Integration**: Implement load balancer management
3. **Service Migration**: Convert task-based to service-based approach
4. **Subdomain Management**: Implement dynamic DNS and routing
5. **Auto-scaling**: Add scaling policies and idle detection
6. **Cost Monitoring**: Implement usage tracking and alerts

This optimization will transform your platform from a basic container launcher to a production-ready, scalable, and cost-effective hosting platform with professional-grade features like custom subdomains, auto-scaling, and enterprise security.
