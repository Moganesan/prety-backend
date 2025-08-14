#!/bin/bash

# EFS Integration Deployment Script
# This script deploys the EFS integration for persistent storage

set -e

echo "🚀 Deploying EFS Integration for Persistent Storage..."

# Configuration
REGION="ap-south-1"
ECR_REPOSITORY="831513893453.dkr.ecr.ap-south-1.amazonaws.com/pretty-deployments"
CLUSTER_NAME="pretty-cluster"
SERVICE_NAME="pretty-service"

# Load environment variables
source .env

# Check required environment variables
if [ -z "$EFS_FILE_SYSTEM_ID" ] || [ -z "$EFS_ACCESS_POINT_ID" ]; then
    echo "❌ Error: EFS_FILE_SYSTEM_ID and EFS_ACCESS_POINT_ID must be set"
    echo "Run the EFS setup script first: ./aws/efs-setup.sh"
    exit 1
fi

echo "📋 Configuration:"
echo "  EFS File System ID: $EFS_FILE_SYSTEM_ID"
echo "  EFS Access Point ID: $EFS_ACCESS_POINT_ID"
echo "  Region: $REGION"
echo ""

# 1. Build and push Docker image
echo "🔨 Building Docker image..."
docker build -t $ECR_REPOSITORY:latest ./docker/project-container/

echo "📤 Pushing Docker image to ECR..."
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ECR_REPOSITORY
docker push $ECR_REPOSITORY:latest

# 2. Update ECS Task Definition
echo "📝 Updating ECS Task Definition..."
TASK_DEFINITION_JSON=$(cat aws/ecs-task-definition.json | \
  sed "s/\${EFS_FILE_SYSTEM_ID}/$EFS_FILE_SYSTEM_ID/g" | \
  sed "s/\${EFS_ACCESS_POINT_ID}/$EFS_ACCESS_POINT_ID/g")

echo "$TASK_DEFINITION_JSON" > /tmp/task-definition.json

# Register new task definition
TASK_DEFINITION_ARN=$(aws ecs register-task-definition \
  --region $REGION \
  --cli-input-json file:///tmp/task-definition.json \
  --query 'taskDefinition.taskDefinitionArn' \
  --output text)

echo "✅ New task definition registered: $TASK_DEFINITION_ARN"

# 3. Update ECS Service
echo "🔄 Updating ECS Service..."
aws ecs update-service \
  --region $REGION \
  --cluster $CLUSTER_NAME \
  --service $SERVICE_NAME \
  --task-definition $TASK_DEFINITION_ARN

echo "✅ ECS Service updated"

# 4. Wait for service to stabilize
echo "⏳ Waiting for service to stabilize..."
aws ecs wait services-stable \
  --region $REGION \
  --cluster $CLUSTER_NAME \
  --services $SERVICE_NAME

echo "✅ Service is stable"

# 5. Run database migration
echo "🗄️ Running database migration..."
npm run prisma:migrate:deploy

echo "✅ Database migration completed"

# 6. Test EFS connectivity
echo "🧪 Testing EFS connectivity..."
# Get a running task
TASK_ARN=$(aws ecs list-tasks \
  --region $REGION \
  --cluster $CLUSTER_NAME \
  --service-name $SERVICE_NAME \
  --query 'taskArns[0]' \
  --output text)

if [ "$TASK_ARN" != "None" ] && [ -n "$TASK_ARN" ]; then
    echo "Testing EFS mount in task: $TASK_ARN"
    
    # Execute command to test EFS
    aws ecs execute-command \
      --region $REGION \
      --cluster $CLUSTER_NAME \
      --task $TASK_ARN \
      --container project-container \
      --command "/bin/sh -c 'df -h /app/project && ls -la /app/project'" \
      --interactive
else
    echo "⚠️ No running tasks found for testing"
fi

echo ""
echo "🎉 EFS Integration Deployment Complete!"
echo ""
echo "📋 Summary:"
echo "  ✅ Docker image built and pushed"
echo "  ✅ ECS Task Definition updated with EFS"
echo "  ✅ ECS Service updated"
echo "  ✅ Database migration completed"
echo ""
echo "🔧 Next steps:"
echo "  1. Monitor container logs for EFS mount success"
echo "  2. Test file persistence across container restarts"
echo "  3. Verify backup functionality"
echo ""
echo "📊 Monitor with:"
echo "  aws ecs describe-services --cluster $CLUSTER_NAME --services $SERVICE_NAME"
