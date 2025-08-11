# ECS Service Usage Guide

## Overview

The ECS service has been updated to support both the existing direct task approach and a new optimized service-based approach. This allows for gradual migration and A/B testing.

## Feature Flag

Control which approach is used via environment variable:

```bash
# Enable optimized approach
AWS_USE_OPTIMIZED_APPROACH=true

# Use existing direct task approach (default)
AWS_USE_OPTIMIZED_APPROACH=false
```

## Available Methods

### 1. Hybrid Methods (Recommended for Migration)

#### `createContainerHybrid(config)`

Automatically chooses between direct task and service-based approach based on feature flag.

```typescript
// Uses feature flag to determine approach
const result = await ecsService.createContainerHybrid({
  projectId: 'project-123',
  userId: 'user-456',
  templateName: 'vite-react-ts',
  prompt: 'Create a simple React app',
});
```

#### `modifyProjectHybrid(projectId, prompt)`

Automatically chooses between direct task modification and ephemeral build based on feature flag.

```typescript
// Uses feature flag to determine approach
const result = await ecsService.modifyProjectHybrid(
  'project-123',
  'Add a navigation menu',
);
```

### 2. Migration Methods

#### `migrateProjectToService(projectId)`

Migrate an existing project from direct task to service-based approach.

```typescript
// Migrate specific project
const result = await ecsService.migrateProjectToService('project-123');
```

#### `batchMigrateProjects(projectIds)`

Migrate multiple projects at once.

```typescript
// Migrate multiple projects
const result = await ecsService.batchMigrateProjects([
  'project-123',
  'project-456',
  'project-789',
]);

console.log(`Successfully migrated: ${result.success.length}`);
console.log(`Failed migrations: ${result.failed.length}`);
console.log(`Errors:`, result.errors);
```

#### `getMigrationStatus()`

Get overall migration status across all projects.

```typescript
const status = await ecsService.getMigrationStatus();
console.log(`Total projects: ${status.total}`);
console.log(`Migrated: ${status.migrated}`);
console.log(`Pending: ${status.pending}`);
console.log(`Failed: ${status.failed}`);

// Individual project status
status.projects.forEach((project) => {
  console.log(`Project ${project.id}: ${project.status}`);
  if (project.serviceName) {
    console.log(`  Service: ${project.serviceName}`);
  }
  if (project.publicUrl) {
    console.log(`  URL: ${project.publicUrl}`);
  }
});
```

#### `rollbackProjectToDirectTask(projectId)`

Rollback a migrated project back to direct task approach.

```typescript
// Rollback specific project
const result = await ecsService.rollbackProjectToDirectTask('project-123');
```

### 3. Infrastructure Health Check

#### `checkOptimizedInfrastructureHealth()`

Verify that all required infrastructure is properly configured.

```typescript
const health = await ecsService.checkOptimizedInfrastructureHealth();

if (health.healthy) {
  console.log('✅ All infrastructure checks passed');
} else {
  console.log('❌ Infrastructure issues detected:');
  health.errors.forEach((error) => console.log(`  - ${error}`));
}

// Individual check results
console.log('VPC/Subnets:', health.checks.subnets ? '✅' : '❌');
console.log('ALB:', health.checks.alb ? '✅' : '❌');
console.log('Listener:', health.checks.listener ? '✅' : '❌');
console.log('Route 53:', health.checks.route53 ? '✅' : '❌');
console.log('ECS:', health.checks.ecs ? '✅' : '❌');
```

## Migration Strategy

### Phase 1: Setup and Testing

1. Deploy new infrastructure (ALB, Route 53, private subnets)
2. Set `AWS_USE_OPTIMIZED_APPROACH=false` (keep existing approach)
3. Test new infrastructure with `checkOptimizedInfrastructureHealth()`

### Phase 2: Gradual Migration

1. Set `AWS_USE_OPTIMIZED_APPROACH=true` for new projects
2. Use `createContainerHybrid()` for new projects
3. Monitor performance and costs

### Phase 3: Existing Project Migration

1. Use `batchMigrateProjects()` to migrate existing projects
2. Monitor migration status with `getMigrationStatus()`
3. Rollback if needed with `rollbackProjectToDirectTask()`

### Phase 4: Full Optimization

1. All projects use optimized approach
2. Remove old direct task code
3. Implement auto-scaling and cost optimization

## Example Migration Script

```typescript
import { ECSService } from './ecs/ecs.service';

async function migrateAllProjects(ecsService: ECSService) {
  try {
    // 1. Check infrastructure health
    const health = await ecsService.checkOptimizedInfrastructureHealth();
    if (!health.healthy) {
      throw new Error('Infrastructure not ready for migration');
    }

    // 2. Get all project IDs
    const projects = await prisma.project.findMany({
      select: { id: true },
    });
    const projectIds = projects.map((p) => p.id);

    // 3. Batch migrate
    const result = await ecsService.batchMigrateProjects(projectIds);

    // 4. Report results
    console.log(`Migration completed:`);
    console.log(`  Success: ${result.success.length}`);
    console.log(`  Failed: ${result.failed.length}`);

    if (result.failed.length > 0) {
      console.log('Failed migrations:');
      Object.entries(result.errors).forEach(([projectId, error]) => {
        console.log(`  Project ${projectId}: ${error}`);
      });
    }

    return result;
  } catch (error) {
    console.error('Migration failed:', error);
    throw error;
  }
}
```

## Rollback Strategy

If issues arise during migration:

```typescript
// 1. Disable optimized approach
process.env.AWS_USE_OPTIMIZED_APPROACH = 'false';

// 2. Rollback specific problematic projects
await ecsService.rollbackProjectToDirectTask('project-123');

// 3. Or rollback all migrated projects
const status = await ecsService.getMigrationStatus();
const migratedProjects = status.projects
  .filter((p) => p.status === 'migrated')
  .map((p) => p.id);

for (const projectId of migratedProjects) {
  try {
    await ecsService.rollbackProjectToDirectTask(projectId);
    console.log(`Rolled back project ${projectId}`);
  } catch (error) {
    console.error(`Failed to rollback project ${projectId}:`, error);
  }
}
```

## Monitoring and Alerts

### Key Metrics to Monitor

- Migration success/failure rates
- Service creation/deletion times
- ALB target group health
- Route 53 DNS propagation
- ECS service stability

### CloudWatch Alarms

```bash
# Service creation failures
aws cloudwatch put-metric-alarm \
  --alarm-name "ECS-Service-Creation-Failures" \
  --alarm-description "Alert when ECS service creation fails" \
  --metric-name "ServiceCreationFailures" \
  --namespace "AWS/ECS" \
  --statistic "Sum" \
  --period 300 \
  --threshold 1 \
  --comparison-operator "GreaterThanThreshold"

# ALB target group health
aws cloudwatch put-metric-alarm \
  --alarm-name "ALB-Target-Health" \
  --alarm-description "Alert when ALB targets become unhealthy" \
  --metric-name "UnHealthyHostCount" \
  --namespace "AWS/ApplicationELB" \
  --statistic "Maximum" \
  --period 60 \
  --threshold 0 \
  --comparison-operator "GreaterThanThreshold"
```

## Troubleshooting

### Common Issues

1. **Service Creation Fails**
   - Check VPC and subnet configuration
   - Verify security group rules
   - Check IAM permissions

2. **Subdomain Not Resolving**
   - Verify Route 53 hosted zone
   - Check ALB listener rules
   - Ensure target group health checks pass

3. **Migration Failures**
   - Check infrastructure health
   - Verify project exists and is accessible
   - Check ECS cluster capacity

### Debug Commands

```bash
# Check ECS services
aws ecs describe-services --cluster your-cluster --services project-123

# Check ALB target groups
aws elbv2 describe-target-groups --names tg-project-123

# Check Route 53 records
aws route53 list-resource-record-sets --hosted-zone-id ZXXXXXXXXX

# Check ECS task logs
aws logs describe-log-groups --log-group-name-prefix "/ecs/project-123"
```

## Best Practices

1. **Always test infrastructure health** before migration
2. **Use batch migration** for multiple projects
3. **Monitor closely** during initial migration
4. **Keep rollback capability** until fully confident
5. **Document any custom configurations** or dependencies
6. **Test both approaches** in parallel before full migration

This hybrid approach ensures a smooth transition to the optimized infrastructure while maintaining system stability and providing easy rollback options.
