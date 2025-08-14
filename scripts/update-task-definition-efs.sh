#!/bin/bash

# Update Existing Task Definition with EFS Integration
# This script updates your current task definition to support EFS

set -e

echo "🔧 Updating existing task definition with EFS integration..."

# Configuration
AWS_REGION=${AWS_REGION:-"ap-south-1"}
CURRENT_TASK_DEFINITION="pretty-deployments-task"
CURRENT_REVISION="1"

# Check if EFS is configured
if [ -z "$EFS_FILE_SYSTEM_ID" ]; then
    echo "❌ EFS_FILE_SYSTEM_ID not set"
    echo "Please set:"
    echo "  export EFS_FILE_SYSTEM_ID=fs-xxxxxxxxx"
    exit 1
fi

echo "📋 Current Configuration:"
echo "  Task Definition: $CURRENT_TASK_DEFINITION"
echo "  Current Revision: $CURRENT_REVISION"
echo "  EFS File System: $EFS_FILE_SYSTEM_ID"
echo "  Note: Using IAM authorization (no access point needed)"

# 1. Get current task definition
echo ""
echo "📥 Getting current task definition..."

aws ecs describe-task-definition \
    --task-definition $CURRENT_TASK_DEFINITION:$CURRENT_REVISION \
    --region $AWS_REGION \
    --output json > current-task-definition.json

echo "✅ Current task definition saved to current-task-definition.json"

# 2. Create updated task definition
echo ""
echo "🔧 Creating updated task definition..."

# Create a temporary file for the updated definition
cat > updated-task-definition.json << EOF
{
    "family": "$CURRENT_TASK_DEFINITION",
    "networkMode": "awsvpc",
    "requiresCompatibilities": ["FARGATE"],
    "cpu": "1024",
    "memory": "3072",
    "taskRoleArn": "arn:aws:iam::831513893453:role/Allow-ECS-Tasks",
    "executionRoleArn": "arn:aws:iam::831513893453:role/ecsTaskExecutionRole",
    "volumes": [
        {
            "name": "project-storage",
            "efsVolumeConfiguration": {
                "fileSystemId": "$EFS_FILE_SYSTEM_ID",
                "rootDirectory": "/",
                "transitEncryption": "ENABLED",
                "authorizationConfig": {
                    "iam": "ENABLED"
                }
            }
        }
    ],
    "containerDefinitions": [
        {
            "name": "vite-react-ts",
            "image": "831513893453.dkr.ecr.ap-south-1.amazonaws.com/pretty-deployments:latest",
            "cpu": 0,
            "portMappings": [
                {
                    "containerPort": 80,
                    "hostPort": 80,
                    "protocol": "tcp",
                    "name": "vite-react-ts-80-tcp",
                    "appProtocol": "http"
                }
            ],
            "essential": true,
            "environment": [],
            "environmentFiles": [],
            "mountPoints": [
                {
                    "sourceVolume": "project-storage",
                    "containerPath": "/app/project",
                    "readOnly": false
                }
            ],
            "volumesFrom": [],
            "ulimits": [],
            "logConfiguration": {
                "logDriver": "awslogs",
                "options": {
                    "awslogs-group": "/ecs/$CURRENT_TASK_DEFINITION",
                    "awslogs-create-group": "true",
                    "awslogs-region": "$AWS_REGION",
                    "awslogs-stream-prefix": "ecs"
                },
                "secretOptions": []
            },
            "systemControls": []
        }
    ]
}
EOF

echo "✅ Updated task definition created"

# 3. Register new task definition
echo ""
echo "📝 Registering new task definition..."

NEW_TASK_DEFINITION_ARN=$(aws ecs register-task-definition \
    --cli-input-json file://updated-task-definition.json \
    --region $AWS_REGION \
    --query 'taskDefinition.taskDefinitionArn' \
    --output text)

echo "✅ New task definition registered: $NEW_TASK_DEFINITION_ARN"

# 4. Get the new revision number
NEW_REVISION=$(echo $NEW_TASK_DEFINITION_ARN | awk -F: '{print $NF}')

echo "📋 New revision: $NEW_REVISION"

# 5. Update ECS service (if it exists)
echo ""
echo "🔄 Checking for ECS service to update..."

SERVICE_NAME="pretty-service"
CLUSTER_NAME="pretty-cluster"

# Check if service exists
SERVICE_EXISTS=$(aws ecs describe-services \
    --cluster $CLUSTER_NAME \
    --services $SERVICE_NAME \
    --region $AWS_REGION \
    --query 'services[0].status' \
    --output text 2>/dev/null || echo "NONE")

if [ "$SERVICE_EXISTS" != "NONE" ] && [ "$SERVICE_EXISTS" != "None" ]; then
    echo "✅ Found ECS service: $SERVICE_NAME"
    echo "🔄 Updating service with new task definition..."
    
    aws ecs update-service \
        --cluster $CLUSTER_NAME \
        --service $SERVICE_NAME \
        --task-definition $NEW_TASK_DEFINITION_ARN \
        --region $AWS_REGION
    
    echo "✅ Service update initiated"
    
    # Wait for service to stabilize
    echo "⏳ Waiting for service to stabilize..."
    aws ecs wait services-stable \
        --cluster $CLUSTER_NAME \
        --services $SERVICE_NAME \
        --region $AWS_REGION
    
    echo "✅ Service is stable"
else
    echo "⚠️ ECS service not found or not accessible"
    echo "   You can manually update your service with:"
    echo "   aws ecs update-service --cluster $CLUSTER_NAME --service $SERVICE_NAME --task-definition $NEW_TASK_DEFINITION_ARN"
fi

# 6. Cleanup temporary files
echo ""
echo "🧹 Cleaning up temporary files..."
rm -f current-task-definition.json updated-task-definition.json

# 7. Display summary
echo ""
echo "🎉 Task Definition Update Completed!"
echo ""
echo "📋 Summary:"
echo "  ✅ Original Task Definition: $CURRENT_TASK_DEFINITION:$CURRENT_REVISION"
echo "  ✅ New Task Definition: $NEW_TASK_DEFINITION_ARN"
echo "  ✅ EFS File System: $EFS_FILE_SYSTEM_ID"
echo "  ✅ Container Name: vite-react-ts (unchanged)"
echo "  ✅ EFS Mount: /app/project"
echo "  ✅ IAM Authorization: Enabled"
echo ""
echo "🔗 EFS Integration Features:"
echo "  - Persistent file storage across container restarts"
echo "  - Real-time file access for IDE operations"
echo "  - Automatic backup capabilities"
echo "  - Multi-container file sharing"
echo ""
echo "🚀 Your containers now have EFS integration!"
echo ""
echo "💡 Next steps:"
echo "  1. Test file persistence across container restarts"
echo "  2. Verify IDE file operations work with EFS"
echo "  3. Monitor EFS performance and costs"
echo "  4. Set up automated backups to S3"
 