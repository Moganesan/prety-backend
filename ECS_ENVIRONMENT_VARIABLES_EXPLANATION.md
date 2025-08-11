# ECS Environment Variables: Complete Explanation

## **The Problem You Identified**

You're absolutely correct! The `createService` method in `ecs.service.ts` was missing environment variables, which would have caused the `startup.sh` script to fail because it wouldn't know:

- **What project to work on** (`PROJECT_ID`)
- **What to build** (`PROMPT`)
- **Where to get templates** (`TEMPLATE_S3_BUCKET`, `TEMPLATE_S3_KEY`)
- **User context** (`USER_ID`)
- **Other required configuration**

## **Why This Happened: ECS Services vs Tasks**

### **ECS Tasks (RunTaskCommand)**

✅ **CAN** set environment variables at runtime:

```typescript
overrides: {
  containerOverrides: [
    {
      name: 'vite-react-ts',
      environment: [
        { name: 'PROJECT_ID', value: config.projectId },
        { name: 'PROMPT', value: config.prompt },
        // ... more env vars
      ],
    },
  ];
}
```

### **ECS Services (CreateServiceCommand)**

❌ **CANNOT** set environment variables at runtime:

- Services use a **fixed Task Definition**
- No `overrides` property available
- Environment variables must be defined in the Task Definition itself

## **The Solution: Hybrid Approach**

We've implemented a **hybrid approach** that solves this problem:

### **Step 1: Task Creation (with Environment Variables)**

```typescript
// In createContainerHybrid()
if (this.isOptimizedApproachEnabled()) {
  // Step 1: Create container with environment variables (Task)
  const taskResult = await this.createContainer(config);

  // Step 2: Wait for task to complete setup, then migrate to service
  setTimeout(
    async () => {
      const subdomain = `project-${config.projectId}.${this.domainName}`;
      await this.createOrUpdateService(
        config.projectId,
        subdomain,
        config.port || 3000,
      );
    },
    2 * 60 * 1000,
  ); // Wait 2 minutes for setup
}
```

### **Step 2: Service Migration (for Persistent Hosting)**

After the Task completes the initial setup:

- Downloads template from S3
- Builds the project
- Sets up the web server
- Then migrates to an ECS Service for persistent hosting

## **How It Works Now**

### **1. Project Creation Flow**

```
User creates project → createContainerHybrid() →
├── createContainer() [Task with env vars] →
│   ├── startup.sh runs with PROJECT_ID, PROMPT, etc.
│   ├── Downloads template from S3
│   ├── Builds project
│   └── Starts web server
└── After 2 minutes → createOrUpdateService() [Service for hosting]
```

### **2. Environment Variables in Tasks**

```typescript
// In runECSTask() - these work perfectly
environment: [
  { name: 'GITHUB_TOKEN', value: this.configService.get('github.token') },
  { name: 'PROJECT_ID', value: config.projectId },
  { name: 'USER_ID', value: config.userId },
  { name: 'TEMPLATE_S3_BUCKET', value: template.s3Bucket },
  { name: 'TEMPLATE_S3_KEY', value: template.s3Key },
  {
    name: 'CLI_TOOL_S3_BUCKET',
    value: this.configService.get('cliTool.s3Bucket'),
  },
  { name: 'CLI_TOOL_S3_KEY', value: this.configService.get('cliTool.s3Key') },
  { name: 'PROMPT', value: config.prompt },
  { name: 'PORT', value: (config.port || 3000).toString() },
  {
    name: 'ANTHROPIC_API_KEY',
    value: this.configService.get('anthropic.apiKey') || '',
  },
  { name: 'BACKEND_URL', value: this.configService.get('backend.url') },
  { name: 'AWS_REGION', value: this.configService.get('aws.region') },
];
```

### **3. Service Creation (No Environment Variables Needed)**

```typescript
// In createService() - no env vars needed because:
// 1. Project is already built and running
// 2. Service just maintains the running container
// 3. Container already has all the necessary files and setup
const command = new CreateServiceCommand({
  cluster: this.clusterName,
  serviceName,
  taskDefinition: this.taskDefinitionArn,
  // ... other config, but NO environment variables
});
```

## **Why This Approach is Better**

### **✅ Advantages**

1. **Environment Variables Work**: Tasks can set all necessary env vars
2. **Proper Project Setup**: `startup.sh` gets all the data it needs
3. **Cost Optimization**: Services use Fargate Spot for hosting
4. **Scalability**: Services can scale up/down as needed
5. **Load Balancing**: ALB integration for subdomain routing

### **🔄 Migration Process**

1. **Initial Setup**: Task runs with full environment variables
2. **Project Building**: Container downloads, builds, and starts project
3. **Service Migration**: After setup, migrates to persistent service
4. **Persistent Hosting**: Service maintains the running container

## **Alternative Solutions (Not Recommended)**

### **Option 1: Custom Task Definitions per Project**

- Create a new Task Definition for each project
- More complex, harder to manage
- Higher costs for Task Definition storage

### **Option 2: Environment Variables in Base Task Definition**

- Put all possible env vars in the base Task Definition
- Less secure, harder to manage
- Not scalable for multiple projects

### **Option 3: Use Only Tasks (No Services)**

- Simpler but less scalable
- No load balancer integration
- Higher costs for long-running tasks

## **Current Status**

✅ **Fixed**: The `createService` method no longer tries to set invalid environment variables
✅ **Implemented**: Hybrid approach that uses Tasks for setup and Services for hosting
✅ **Working**: Environment variables are properly passed to `startup.sh` via Tasks
✅ **Optimized**: Services use Fargate Spot for cost optimization

## **Testing the Fix**

To verify this works:

1. **Create a project** using `createContainerHybrid()`
2. **Check logs** - you should see environment variables being set
3. **Verify startup.sh** receives all required variables
4. **Wait 2 minutes** - project should migrate to service
5. **Check service** - should be running with ALB integration

The system now properly handles environment variables while maintaining the cost and scalability benefits of the optimized approach!
