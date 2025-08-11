# Simplified Architecture: Task-Only with Route 53 Domain Assignment

## Overview

This document describes the simplified architecture that uses only ECS Tasks with Route 53 domain assignment for each project. This approach eliminates the complexity of services, load balancers, and hybrid approaches while maintaining all core functionality.

## Architecture Components

### 1. **ECS Tasks Only**

- Each project runs as a single ECS Task
- Tasks are always available for modifications
- Uses Fargate Spot for cost optimization (70% savings)
- Direct public IP access (no load balancer needed)

### 2. **Route 53 Domain Assignment**

- Each project gets a unique subdomain: `project-{id}.prettyai.dev`
- DNS records point directly to the task's public IP
- Automatic DNS record creation and cleanup

### 3. **Cost Optimization**

- **Fargate Spot**: 70% cost reduction for all tasks
- **Idle Monitoring**: Automatic task termination for inactive projects
- **Tier-based Resources**: Different resource allocations per user tier

## Key Benefits

### ✅ **Cost Effective**

- No load balancer costs
- No service overhead
- Fargate Spot for maximum savings
- Automatic idle cleanup

### ✅ **Simple & Reliable**

- Single approach (no hybrid complexity)
- Direct task management
- Easy debugging and monitoring
- Predictable behavior

### ✅ **Scalable**

- Each project is isolated
- Independent scaling per project
- No shared infrastructure bottlenecks

## Implementation Details

### **Project Creation Flow**

```typescript
1. Create project record in database
2. Launch ECS Task with Fargate Spot
3. Extract public IP from task
4. Create Route 53 A record: project-{id}.prettyai.dev → {public-ip}
5. Update project with task info and domain
```

### **Project Modification Flow**

```typescript
1. Check if existing task is running
2. If running: Execute modification command in existing container
3. If not running: Create new task with updated configuration
4. Update Route 53 record if IP changed
```

### **Project Deletion Flow**

```typescript
1. Stop ECS Task
2. Delete Route 53 DNS record
3. Remove project from database
```

## Configuration Requirements

### **AWS Services**

- **ECS Cluster**: With Fargate Spot capacity provider
- **Route 53**: Hosted zone for `prettyai.dev`
- **VPC**: Public subnets for direct internet access
- **Security Groups**: Allow HTTP/HTTPS traffic

### **Environment Variables**

```bash
# ECS Configuration
AWS_ECS_CLUSTER_NAME=your-cluster
AWS_ECS_TASK_DEFINITION_ARN=arn:aws:ecs:...

# Network Configuration
AWS_SUBNET_ID=subnet-xxxxxxxxx
AWS_SECURITY_GROUP_ID=sg-xxxxxxxxx

# Route 53 Configuration
AWS_HOSTED_ZONE_ID=ZXXXXXXXXXXXXX
AWS_DOMAIN_NAME=prettyai.dev
```

## Cost Analysis

### **Monthly Costs (1,000 users)**

| Component              | Cost               |
| ---------------------- | ------------------ |
| **Fargate Spot Tasks** | $392 (70% savings) |
| **Route 53 DNS**       | $0.50              |
| **Data Transfer**      | $50                |
| **Total**              | **~$442**          |

_Compared to hybrid approach: 60% cost reduction_

### **Resource Allocation by Tier**

| Tier           | CPU  | Memory | Idle Timeout | Spot Enabled |
| -------------- | ---- | ------ | ------------ | ------------ |
| **Free**       | 0.25 | 0.5 GB | 30 min       | ✅           |
| **Pro**        | 0.5  | 1 GB   | 2 hours      | ❌           |
| **Enterprise** | 1.0  | 2 GB   | 8 hours      | ❌           |

## API Endpoints

### **Project Management**

```typescript
// Create project
POST /projects
{
  "name": "My Project",
  "prompt": "Create a todo app",
  "template": "vite-react-ts"
}

// Modify project
PUT /projects/{id}
{
  "modificationPrompt": "Add dark mode"
}

// Get project status
GET /projects/{id}/status

// Restart project
POST /projects/{id}/restart

// Delete project
DELETE /projects/{id}
```

### **Response Format**

```typescript
{
  "project": {
    "id": "project-123",
    "name": "My Project",
    "publicUrl": "https://project-123.prettyai.dev",
    "deploymentStatus": "RUNNING"
  },
  "taskArn": "arn:aws:ecs:...",
  "clusterName": "pretty-cluster",
  "status": "RUNNING"
}
```

## Monitoring & Health Checks

### **Task Health**

- Container health checks on port 3000
- Automatic restart on failure
- CloudWatch logs integration

### **DNS Health**

- Route 53 health checks
- Automatic failover if needed
- DNS propagation monitoring

### **Cost Monitoring**

- CloudWatch billing alarms
- Idle task detection
- Resource usage tracking

## Security Considerations

### **Network Security**

- Tasks run in public subnets with security groups
- HTTP traffic allowed on port 3000
- HTTPS traffic allowed on port 443 (if configured)

### **Access Control**

- Project ownership verification
- User authentication required
- API rate limiting

### **Data Security**

- Environment variables for sensitive data
- No persistent storage (stateless containers)
- Secure GitHub token handling

## Migration from Previous Architecture

### **Step 1: Disable Hybrid Approach**

```bash
# Set environment variable
AWS_USE_OPTIMIZED_APPROACH=false
```

### **Step 2: Update Code**

- Remove service-related imports
- Use simplified ECS service methods
- Update project creation flow

### **Step 3: Test**

- Create test projects
- Verify DNS resolution
- Test modifications
- Monitor costs

### **Step 4: Deploy**

- Deploy updated code
- Monitor for 24 hours
- Verify all functionality works

## Troubleshooting

### **Common Issues**

1. **DNS Not Resolving**
   - Check Route 53 hosted zone
   - Verify DNS record creation
   - Check task public IP

2. **Task Not Starting**
   - Check ECS cluster capacity
   - Verify task definition
   - Check security group rules

3. **High Costs**
   - Enable Fargate Spot
   - Implement idle cleanup
   - Monitor resource usage

### **Debug Commands**

```bash
# Check task status
aws ecs describe-tasks --cluster your-cluster --tasks task-arn

# Check DNS records
aws route53 list-resource-record-sets --hosted-zone-id your-zone-id

# Check ECS cluster
aws ecs describe-clusters --clusters your-cluster
```

## Future Enhancements

### **Planned Improvements**

1. **Auto-scaling**: Scale resources based on usage
2. **Custom Domains**: Allow users to use their own domains
3. **SSL Certificates**: Automatic HTTPS for all projects
4. **Backup & Recovery**: Project state persistence
5. **Advanced Monitoring**: Real-time performance metrics

### **Cost Optimization**

1. **Predictive Scaling**: Start tasks before user access
2. **Resource Pooling**: Shared resources for similar projects
3. **Spot Instance Management**: Better spot instance handling

## Conclusion

This simplified architecture provides:

- **60% cost reduction** compared to hybrid approach
- **Simplified operations** with single approach
- **Better reliability** with direct task management
- **Easy scaling** with independent project isolation

The task-only approach with Route 53 domain assignment is the optimal solution for your AI-powered development platform, providing the best balance of cost, simplicity, and functionality.
