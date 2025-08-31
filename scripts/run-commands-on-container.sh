PROJECT_ID="your_project_id"
MOD_PROMPT="your modification prompt"

aws ecs execute-command \
  --region ap-south-1 \
  --cluster pretty-deployments \
  --task <TASK_ARN> \
  --container vite-react-ts \
  --interactive \
  --command "/bin/sh -lc 'ls -la'"