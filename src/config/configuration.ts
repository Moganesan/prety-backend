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
  githubOrg: process.env.GITHUB_ORG || 'pretty-developer',
  githubApiUrl: process.env.GITHUB_API_URL || 'https://api.github.com',
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    s3Bucket: process.env.AWS_S3_BUCKET,
    ecsClusterName: process.env.AWS_ECS_CLUSTER_NAME,
    ecsTaskDefinitionArn: process.env.AWS_ECS_TASK_DEFINITION_ARN,
    subnetId: process.env.AWS_SUBNET_ID,
    securityGroupId: process.env.AWS_SECURITY_GROUP_ID,
    // New configurations for optimized approach
    vpcId: process.env.AWS_VPC_ID,
    albArn: process.env.AWS_ALB_ARN,
    listenerArn: process.env.AWS_LISTENER_ARN,
    hostedZoneId: process.env.AWS_HOSTED_ZONE_ID,
    domainName: process.env.AWS_DOMAIN_NAME || 'prettyai.dev',
    albDomainName: process.env.AWS_ALB_DOMAIN_NAME,
    // Feature flag to enable optimized approach
    useOptimizedApproach: process.env.AWS_USE_OPTIMIZED_APPROACH === 'true',
    // Backend URL for project updates
    backendUrl: process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3001}`,
  },
  cliTool: {
    s3Bucket: process.env.CLI_TOOL_S3_BUCKET,
    s3Key: process.env.CLI_TOOL_S3_KEY,
  },
  template: {
    s3Bucket: process.env.TEMPLATE_S3_BUCKET,
    s3Key: process.env.TEMPLATE_S3_KEY,
  },
});
