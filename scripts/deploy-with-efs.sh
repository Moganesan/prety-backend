#!/bin/bash

# Deploy with EFS Integration Script
# This script sets up EFS and deploys the container with EFS integration

set -e

echo "🚀 Deploying with EFS Integration..."

# Configuration
AWS_REGION=${AWS_REGION:-"ap-south-1"}
ECR_REPOSITORY=${ECR_REPOSITORY:-"831513893453.dkr.ecr.ap-south-1.amazonaws.com/prety-backend"}
ECS_CLUSTER_NAME=${ECS_CLUSTER_NAME:-"pretty-cluster"}
ECS_SERVICE_NAME=${ECS_SERVICE_NAME:-"pretty-service"}

# Check if EFS is already set up
if [ -z "$EFS_FILE_SYSTEM_ID" ] || [ -z "$EFS_ACCESS_POINT_ID" ]; then
    echo "🔧 Setting up EFS..."
    
    # Run EFS setup
    echo "📁 Creating EFS file system and access point..."
    source ./aws/efs-setup.sh
    
    # Export the created IDs
    export EFS_FILE_SYSTEM_ID
    export EFS_ACCESS_POINT_ID
    
    echo "✅ EFS setup completed"
    echo "  File System ID: $EFS_FILE_SYSTEM_ID"
    echo "  Access Point ID: $EFS_ACCESS_POINT_ID"
else
    echo "✅ EFS already configured"
    echo "  File System ID: $EFS_FILE_SYSTEM_ID"
    echo "  Access Point ID: $EFS_ACCESS_POINT_ID"
fi

# 1. Build and push Docker image
echo ""
echo "🐳 Building and pushing Docker image..."

# Build the image
docker build -t $ECR_REPOSITORY:latest ./docker/project-container/

# Push to ECR
docker push $ECR_REPOSITORY:latest

echo "✅ Docker image pushed successfully"

# 2. Update ECS Task Definition
echo ""
echo "📋 Updating ECS Task Definition..."

# Read and substitute EFS variables
TASK_DEFINITION_JSON=$(cat aws/ecs-task-definition.json | \
    sed "s/\${EFS_FILE_SYSTEM_ID}/$EFS_FILE_SYSTEM_ID/g" | \
    sed "s/\${EFS_ACCESS_POINT_ID}/$EFS_ACCESS_POINT_ID/g")

# Register new task definition
TASK_DEFINITION_ARN=$(aws ecs register-task-definition \
    --cli-input-json "$TASK_DEFINITION_JSON" \
    --region $AWS_REGION \
    --query 'taskDefinition.taskDefinitionArn' \
    --output text)

echo "✅ Task definition updated: $TASK_DEFINITION_ARN"

# 3. Update ECS Service
echo ""
echo "🔄 Updating ECS Service..."

aws ecs update-service \
    --cluster $ECS_CLUSTER_NAME \
    --service $ECS_SERVICE_NAME \
    --task-definition $TASK_DEFINITION_ARN \
    --region $AWS_REGION

echo "✅ Service update initiated"

# 4. Wait for service to stabilize
echo ""
echo "⏳ Waiting for service to stabilize..."

aws ecs wait services-stable \
    --cluster $ECS_CLUSTER_NAME \
    --services $ECS_SERVICE_NAME \
    --region $AWS_REGION

echo "✅ Service is stable"

# 5. Run database migrations
echo ""
echo "🗄️ Running database migrations..."

npm run prisma:migrate:deploy

echo "✅ Database migrations completed"

# 6. Test EFS integration
echo ""
echo "🧪 Testing EFS integration..."

# Get a running task
TASK_ARN=$(aws ecs list-tasks \
    --cluster $ECS_CLUSTER_NAME \
    --service-name $ECS_SERVICE_NAME \
    --region $AWS_REGION \
    --query 'taskArns[0]' \
    --output text)

if [ "$TASK_ARN" != "None" ] && [ -n "$TASK_ARN" ]; then
    echo "🔍 Testing EFS mount in container..."
    
    # Execute command to test EFS
    aws ecs execute-command \
        --cluster $ECS_CLUSTER_NAME \
        --task $TASK_ARN \
        --container project-container \
        --command "/bin/bash -c 'df -h /app/efs-mount && ls -la /app/efs-mount/projects/'" \
        --interactive \
        --region $AWS_REGION
else
    echo "⚠️ No running tasks found for testing"
fi

# 7. Display deployment summary
echo ""
echo "🎉 Deployment with EFS Integration Completed!"
echo ""
echo "📋 Deployment Summary:"
echo "  ✅ EFS File System: $EFS_FILE_SYSTEM_ID"
echo "  ✅ EFS Access Point: $EFS_ACCESS_POINT_ID"
echo "  ✅ Docker Image: $ECR_REPOSITORY:latest"
echo "  ✅ Task Definition: $TASK_DEFINITION_ARN"
echo "  ✅ ECS Service: $ECS_SERVICE_NAME"
echo "  ✅ Database: Migrations applied"
echo ""
echo "🔗 EFS Structure:"
echo "  /projects/"
echo "  └── project-{id}/"
echo "      └── template/"
echo ""
echo "📁 Container Paths:"
echo "  EFS Mount: /app/efs-mount"
echo "  Project: /app/efs-mount/projects/{project-id}"
echo "  Template: /app/efs-mount/projects/{project-id}/template"
echo ""
echo "🚀 Your containers now have persistent storage with EFS!"
echo ""
echo "💡 Next steps:"
echo "  1. Test file persistence across container restarts"
echo "  2. Monitor EFS performance and costs"
echo "  3. Set up automated backups to S3"
echo "  4. Configure CloudWatch alarms for EFS metrics"
