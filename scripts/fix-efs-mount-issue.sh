#!/bin/bash

# Fix EFS Mount Issue Script
# This script removes automatic EFS mounting from the task definition
# and lets the startup script handle EFS mounting manually

set -e

echo "🔧 Fixing EFS mount issue..."

# Configuration
AWS_REGION=${AWS_REGION:-"ap-south-1"}
CURRENT_TASK_DEFINITION="pretty-deployments-task"
CURRENT_REVISION="2"

echo "📋 Current Configuration:"
echo "  Task Definition: $CURRENT_TASK_DEFINITION"
echo "  Current Revision: $CURRENT_REVISION"
echo "  Region: $AWS_REGION"

# 1. Get current task definition
echo ""
echo "📥 Getting current task definition..."

aws ecs describe-task-definition \
    --task-definition $CURRENT_TASK_DEFINITION:$CURRENT_REVISION \
    --region $AWS_REGION \
    --output json > current-task-definition.json

echo "✅ Current task definition saved to current-task-definition.json"

# 2. Create fixed task definition (without automatic EFS mount)
echo ""
echo "🔧 Creating fixed task definition..."

# Create a temporary file for the fixed definition
cat > fixed-task-definition.json << EOF
{
    "family": "$CURRENT_TASK_DEFINITION",
    "networkMode": "awsvpc",
    "requiresCompatibilities": ["FARGATE"],
    "cpu": "1024",
    "memory": "3072",
    "taskRoleArn": "arn:aws:iam::831513893453:role/Allow-ECS-Tasks",
    "executionRoleArn": "arn:aws:iam::831513893453:role/ecsTaskExecutionRole",
    "volumes": [],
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
            "mountPoints": [],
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

echo "✅ Fixed task definition created"

# 3. Register new task definition
echo ""
echo "📝 Registering fixed task definition..."

NEW_TASK_DEFINITION_ARN=$(aws ecs register-task-definition \
    --cli-input-json file://fixed-task-definition.json \
    --region $AWS_REGION \
    --query 'taskDefinition.taskDefinitionArn' \
    --output text)

echo "✅ Fixed task definition registered: $NEW_TASK_DEFINITION_ARN"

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
    echo "🔄 Updating service with fixed task definition..."
    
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
rm -f current-task-definition.json fixed-task-definition.json

# 7. Display summary
echo ""
echo "🎉 EFS Mount Issue Fixed!"
echo ""
echo "📋 Summary:"
echo "  ✅ Original Task Definition: $CURRENT_TASK_DEFINITION:$CURRENT_REVISION"
echo "  ✅ Fixed Task Definition: $NEW_TASK_DEFINITION_ARN"
echo "  ✅ Removed automatic EFS mounting"
echo "  ✅ EFS will be mounted manually by startup script"
echo ""
echo "🔗 What Changed:"
echo "  - Removed 'volumes' section with EFS configuration"
echo "  - Removed 'mountPoints' from container definition"
echo "  - EFS mounting is now handled by startup.sh script"
echo ""
echo "🚀 Next Steps:"
echo "  1. Test creating a new project"
echo "  2. Verify EFS mounting works in startup script"
echo "  3. Check file persistence across container restarts"
echo ""
echo "💡 The startup script will now handle EFS mounting manually:"
echo "   - Mount EFS to /app/efs-mount"
echo "   - Create project directory in EFS"
echo "   - Set up symlink for compatibility"
