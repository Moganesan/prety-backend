#!/bin/bash

echo "🔧 ECS Task Definition Update Script"
echo "===================================="

# Configuration
TASK_DEFINITION_FAMILY="pretty-deployments-task"
NEW_PORT="3000"

echo ""
echo "📊 Current Task Definition:"
aws ecs describe-task-definition \
    --task-definition $TASK_DEFINITION_FAMILY \
    --query 'taskDefinition.containerDefinitions[0].portMappings' \
    --output table

echo ""
echo "🔧 Creating new task definition revision with port $NEW_PORT..."

# Get current task definition
CURRENT_TASK_DEF=$(aws ecs describe-task-definition --task-definition $TASK_DEFINITION_FAMILY --output json)

# Update port mappings in the task definition
UPDATED_TASK_DEF=$(echo "$CURRENT_TASK_DEF" | jq --arg port "$NEW_PORT" '
  .taskDefinition.containerDefinitions[0].portMappings[0] = {
    "name": "vite-react-ts-\($port)-tcp",
    "containerPort": ($port | tonumber),
    "hostPort": ($port | tonumber),
    "protocol": "tcp",
    "appProtocol": "http"
  }
')

# Register new task definition
echo "$UPDATED_TASK_DEF" | aws ecs register-task-definition --cli-input-json file:///dev/stdin

if [ $? -eq 0 ]; then
    echo "✅ Successfully created new task definition revision"
    echo ""
    echo "📊 Updated Task Definition:"
    aws ecs describe-task-definition \
        --task-definition $TASK_DEFINITION_FAMILY \
        --query 'taskDefinition.containerDefinitions[0].portMappings' \
        --output table
    
    echo ""
    echo "📋 Next Steps:"
    echo "1. Update your ECS service to use the new task definition revision"
    echo "2. Redeploy your container"
    echo "3. Test access on port $NEW_PORT"
else
    echo "❌ Failed to create new task definition revision"
    exit 1
fi
