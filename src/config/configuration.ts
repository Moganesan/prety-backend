export default () => ({
  port: parseInt(process.env.PORT, 10) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  database: {
    url: process.env.DATABASE_URL,
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackUrl: process.env.GOOGLE_CALLBACK_URL,
  },
  githubOAuth: {
    clientId: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
    callbackUrl: process.env.GITHUB_CALLBACK_URL,
  },
  cookie: {
    secret: process.env.COOKIE_SECRET,
  },
  frontend: {
    url: process.env.FRONTEND_URL,
  },
  domain: process.env.DOMAIN,
  mail: {
    host: process.env.MAIL_HOST,
    port: parseInt(process.env.MAIL_PORT, 10) || 587,
    user: process.env.MAIL_USER,
    pass: process.env.MAIL_PASS,
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
  },
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY,
  },
  github: {
    token: process.env.GITHUB_TOKEN,
  },
  backend: {
    url: process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3001}`,
  },
  githubOrg: process.env.GITHUB_ORG || 'pretty-developer',
  githubApiUrl: process.env.GITHUB_API_URL || 'https://api.github.com',
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    s3Bucket: process.env.AWS_S3_BUCKET,
    ecsClusterName: process.env.AWS_ECS_CLUSTER_NAME,
    ecsTaskDefinitionArn: process.env.AWS_ECS_TASK_DEFINITION_ARN,
    ecsOldProjectTaskDefinitionArn: process.env.AWS_ECS_OLD_PROJECT_TASK_DEFINITION_ARN,
    subnetId: process.env.AWS_SUBNET_ID,
    securityGroupId: process.env.AWS_SECURITY_GROUP_ID,
    // Route 53 configuration for domain assignment
    hostedZoneId: process.env.AWS_HOSTED_ZONE_ID,
    domainName: process.env.AWS_DOMAIN_NAME || 'prettyai.dev',
    // EFS configuration for persistent storage
    efsFileSystemId: process.env.AWS_EFS_FILE_SYSTEM_ID,
    efsAccessPointId: process.env.AWS_EFS_ACCESS_POINT_ID,
    // Backend URL for project updates
    backendUrl: process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3001}`,
  },
  payments: {
    razorpay: {
      keyId: process.env.RAZORPAY_KEY_ID,
      keySecret: process.env.RAZORPAY_KEY_SECRET,
      webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
      callbackUrl: process.env.RAZORPAY_CALLBACK_URL,
      usdInrRate: process.env.RAZORPAY_USD_INR_RATE || 86,
      creditsPerUsd: process.env.RAZORPAY_CREDITS_PER_USD || 5,
    },
  },
  cliTool: {
    s3Bucket: process.env.CLI_TOOL_S3_BUCKET,
    s3Key: process.env.CLI_TOOL_S3_KEY,
  },
  template: {
    s3Bucket: process.env.TEMPLATE_S3_BUCKET,
    s3Key: process.env.TEMPLATE_S3_KEY,
  },
  efs: {
    fileSystemId: process.env.AWS_EFS_FILE_SYSTEM_ID,
    accessPointId: process.env.AWS_EFS_ACCESS_POINT_ID,
    mountPath: process.env.EFS_MOUNT_PATH || '/app/efs-mount',
    projectPath: process.env.EFS_PROJECT_PATH || '/app/project',
  },
});
