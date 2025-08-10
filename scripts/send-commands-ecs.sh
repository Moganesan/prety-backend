#!/bin/bash
# Script to send commands to an ECS task
# Usage: ./scripts/send-commands-ecs.sh

# Usage: PROJECT_ID=your_project_id ./scripts/send-commands-ecs.sh <task-id>
# Or: ./scripts/send-commands-ecs.sh <task-id> <project_id>

set -e

if [ -z "$1" ]; then
  echo "Usage: $0 <task-id> [project_id]"
  exit 1
fi

TASK_ID="$1"
PROJECT_ID="${2:-$PROJECT_ID}"

if [ -z "$PROJECT_ID" ]; then
  echo "Error: PROJECT_ID must be set as an environment variable or passed as the second argument."
  exit 1
fi

aws ecs execute-command \
  --region ap-south-1 \
  --cluster pretty-deployments \
  --task "$TASK_ID" \
  --container vite-react-ts \
  --command "cat /app/projects/$PROJECT_ID/template/ai-response.json" \
  --interactive