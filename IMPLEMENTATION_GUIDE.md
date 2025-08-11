# Implementation Guide: ECS Service Optimization with ALB + Route 53

## Overview

This guide will help you migrate from your current direct ECS task approach to an optimized service-based approach with Application Load Balancer (ALB) integration and custom subdomains for each project.

## Prerequisites

- AWS CLI configured with appropriate permissions
- Existing ECS cluster with Fargate capacity providers
- VPC with public and private subnets
- Route 53 hosted zone for `prettyai.dev`

## Phase 1: Infrastructure Setup

### 1.1 VPC Configuration

**Current State**: You're using public subnets with `assignPublicIp: 'ENABLED'`

**Target State**: Private subnets for ECS tasks, public subnets for ALB

```bash
# Create private subnets for ECS tasks
aws ec2 create-subnet \
  --vpc-id vpc-xxxxxxxxx \
  --cidr-block 10.0.2.0/24 \
  --availability-zone us-east-1a \
  --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=ECS-Private-Subnet-1a}]'

aws ec2 create-subnet \
  --vpc-id vpc-xxxxxxxxx \
  --cidr-block 10.0.3.0/24 \
  --availability-zone us-east-1b \
  --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=ECS-Private-Subnet-1b}]'

# Create public subnets for ALB (if not already exist)
aws ec2 create-subnet \
  --vpc-id vpc-xxxxxxxxx \
  --cidr-block 10.0.0.0/24 \
  --availability-zone us-east-1a \
  --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=ALB-Public-Subnet-1a}]'

aws ec2 create-subnet \
  --vpc-id vpc-xxxxxxxxx \
  --cidr-block 10.0.1.0/24 \
  --availability-zone us-east-1b \
  --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=ALB-Public-Subnet-1b}]'
```

### 1.2 NAT Gateway Setup

ECS tasks in private subnets need internet access for S3, ECR, etc.

```bash
# Create Elastic IP for NAT Gateway
aws ec2 allocate-address --domain vpc

# Create NAT Gateway
aws ec2 create-nat-gateway \
  --subnet-id subnet-public-1a \
  --allocation-id eipalloc-xxxxxxxxx

# Create route table for private subnets
aws ec2 create-route-table --vpc-id vpc-xxxxxxxxx

# Add route to NAT Gateway
aws ec2 create-route \
  --route-table-id rtb-xxxxxxxxx \
  --destination-cidr-block 0.0.0.0/0 \
  --nat-gateway-id nat-xxxxxxxxx

# Associate route table with private subnets
aws ec2 associate-route-table \
  --subnet-id subnet-private-1a \
  --route-table-id rtb-xxxxxxxxx

aws ec2 associate-route-table \
  --subnet-id subnet-private-1b \
  --route-table-id rtb-xxxxxxxxx
```

### 1.3 VPC Endpoints (Optional - Reduces NAT Gateway costs)

```bash
# Create VPC endpoints for AWS services
aws ec2 create-vpc-endpoint \
  --vpc-id vpc-xxxxxxxxx \
  --service-name com.amazonaws.us-east-1.ecs \
  --subnet-ids subnet-private-1a subnet-private-1b

aws ec2 create-vpc-endpoint \
  --vpc-id vpc-xxxxxxxxx \
  --service-name com.amazonaws.us-east-1.ecr.api \
  --subnet-ids subnet-private-1a subnet-private-1b

aws ec2 create-vpc-endpoint \
  --vpc-id vpc-xxxxxxxxx \
  --service-name com.amazonaws.us-east-1.ecr.dkr \
  --subnet-ids subnet-private-1a subnet-private-1b

aws ec2 create-vpc-endpoint \
  --vpc-id vpc-xxxxxxxxx \
  --service-name com.amazonaws.us-east-1.s3 \
  --subnet-ids subnet-private-1a subnet-private-1b
```

### 1.4 ECS Cluster Capacity Providers

```bash
# Add Fargate Spot capacity provider to your cluster
aws ecs put-cluster-capacity-providers \
  --cluster your-cluster-name \
  --capacity-providers FARGATE FARGATE_SPOT \
  --default-capacity-provider-strategy \
    capacityProvider=FARGATE,base=1,weight=1 \
    capacityProvider=FARGATE_SPOT,weight=2
```

### 1.5 Application Load Balancer

```bash
# Create ALB
aws elbv2 create-load-balancer \
  --name prettyai-alb \
  --subnets subnet-public-1a subnet-public-1b \
  --security-groups sg-alb-xxxxxxxxx \
  --scheme internet-facing \
  --type application

# Create HTTPS listener (port 443)
aws elbv2 create-listener \
  --load-balancer-arn arn:aws:elasticloadbalancing:us-east-1:account:loadbalancer/app/prettyai-alb/xxxxxxxxx \
  --protocol HTTPS \
  --port 443 \
  --certificates CertificateArn=arn:aws:acm:us-east-1:account:certificate/xxxxxxxxx \
  --default-actions Type=fixed-response,FixedResponseConfig={StatusCode=404,ContentType=text/plain,MessageBody="Not Found"}

# Create HTTP listener (port 80) - redirect to HTTPS
aws elbv2 create-listener \
  --load-balancer-arn arn:aws:elasticloadbalancing:us-east-1:account:account:loadbalancer/app/prettyai-alb/xxxxxxxxx \
  --protocol HTTP \
  --port 80 \
  --default-actions Type=redirect,RedirectConfig={Protocol=HTTPS,Port=443,StatusCode=HTTP_301}
```

### 1.6 ACM Certificate

```bash
# Request certificate for *.prettyai.dev
aws acm request-certificate \
  --domain-names "*.prettyai.dev" "prettyai.dev" \
  --validation-method DNS \
  --subject-alternative-names "*.prettyai.dev" "prettyai.dev"

# Validate certificate (follow DNS validation instructions)
aws acm describe-certificate --certificate-arn arn:aws:acm:us-east-1:account:certificate/xxxxxxxxx
```

## Phase 2: Environment Configuration

### 2.1 Update Environment Variables

Add these to your `.env` file:

```bash
# Network Configuration
AWS_VPC_ID=vpc-xxxxxxxxx
AWS_SUBNET_ID=subnet-private-1a  # Use private subnet for ECS tasks

# Load Balancer Configuration
AWS_ALB_ARN=arn:aws:elasticloadbalancing:us-east-1:account:loadbalancer/app/prettyai-alb/xxxxxxxxx
AWS_LISTENER_ARN=arn:aws:elasticloadbalancing:us-east-1:account:listener/app/prettyai-alb/xxxxxxxxx/xxxxxxxxx

# Route 53 Configuration
AWS_HOSTED_ZONE_ID=ZXXXXXXXXX
AWS_DOMAIN_NAME=prettyai.dev
AWS_ALB_DOMAIN_NAME=prettyai-alb-xxxxxxxxx.us-east-1.elb.amazonaws.com

# Backend URL
BACKEND_URL=https://api.prettyai.dev
```

### 2.2 Install Required AWS SDK Packages

```bash
npm install @aws-sdk/client-elasticloadbalancingv2 @aws-sdk/client-route-53
```

## Phase 3: Code Migration

### 3.1 Update ECS Service

The code has been updated to include:

- `createOrUpdateService()` - Creates ECS services with ALB integration
- `runEphemeralBuild()` - Runs cost-optimized build tasks with Fargate Spot
- Subdomain management for `project-{id}.prettyai.dev`

### 3.2 Update Projects Service

Projects now:

- Create services instead of direct tasks
- Get custom subdomains automatically
- Use ephemeral builds for modifications

### 3.3 Database Schema Updates

Ensure your project table supports the new fields:

```sql
-- Add service-related fields if needed
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "serviceName" TEXT;
ALTER TABLE "Project" ADD COLUMN IF NOT EXISTS "subdomain" TEXT;
```

## Phase 4: Testing and Validation

### 4.1 Test Service Creation

```bash
# Test creating a new project
curl -X POST http://localhost:3001/graphql \
  -H "Content-Type: application/json" \
  -d '{
    "query": "mutation { createProject(input: { name: \"Test Project\", prompt: \"Create a simple React app\", template: \"vite-react-ts\" }) { project { id name publicUrl } } }"
  }'
```

### 4.2 Verify Infrastructure

```bash
# Check ECS service
aws ecs describe-services --cluster your-cluster --services project-{project-id}

# Check ALB target group
aws elbv2 describe-target-groups --names tg-project-{project-id}

# Check Route 53 record
aws route53 list-resource-record-sets --hosted-zone-id ZXXXXXXXXX --query "ResourceRecordSets[?Name == 'project-{project-id}.prettyai.dev.']"
```

### 4.3 Test Subdomain Access

```bash
# Test subdomain resolution
curl -H "Host: project-{project-id}.prettyai.dev" https://prettyai-alb-xxxxxxxxx.us-east-1.elb.amazonaws.com

# Test HTTPS redirect
curl -I http://project-{project-id}.prettyai.dev
```

## Phase 5: Production Deployment

### 5.1 Gradual Migration

1. **Week 1**: Deploy new infrastructure alongside existing
2. **Week 2**: Migrate 10% of new projects to new approach
3. **Week 3**: Migrate 50% of new projects
4. **Week 4**: Migrate all new projects
5. **Week 5-6**: Migrate existing projects during low-usage periods

### 5.2 Monitoring and Alerts

```bash
# CloudWatch alarms for cost monitoring
aws cloudwatch put-metric-alarm \
  --alarm-name "ECS-Fargate-Cost-Alert" \
  --alarm-description "Alert when ECS Fargate costs exceed threshold" \
  --metric-name "EstimatedCharges" \
  --namespace "AWS/Billing" \
  --statistic "Maximum" \
  --period 86400 \
  --threshold 50 \
  --comparison-operator "GreaterThanThreshold"

# Auto-scaling alarms
aws cloudwatch put-metric-alarm \
  --alarm-name "ECS-Service-Scale-Out" \
  --alarm-description "Scale out when CPU > 70%" \
  --metric-name "CPUUtilization" \
  --namespace "AWS/ECS" \
  --statistic "Average" \
  --period 60 \
  --threshold 70 \
  --comparison-operator "GreaterThanThreshold"
```

### 5.3 Cost Optimization

1. **Fargate Spot**: Use for all build tasks and non-critical workloads
2. **Scale to Zero**: Stop idle projects after 30 minutes of inactivity
3. **Resource Right-sizing**: Start with 0.25 vCPU/512MB, scale up as needed
4. **VPC Endpoints**: Reduce NAT Gateway egress costs

## Troubleshooting

### Common Issues

1. **Service Creation Fails**
   - Check VPC, subnet, and security group configurations
   - Verify task definition exists and is compatible
   - Check IAM permissions for ECS, ELB, and Route 53

2. **Subdomain Not Resolving**
   - Verify Route 53 hosted zone configuration
   - Check ALB listener rules
   - Ensure target group health checks pass

3. **Tasks Not Starting**
   - Check private subnet routing (NAT Gateway)
   - Verify security group allows outbound traffic
   - Check ECS service logs in CloudWatch

4. **High Costs**
   - Monitor Fargate Spot usage
   - Implement idle project detection
   - Use VPC endpoints to reduce NAT costs

### Debug Commands

```bash
# Check ECS service events
aws ecs describe-services --cluster your-cluster --services project-{project-id} --query "services[0].events"

# Check target group health
aws elbv2 describe-target-health --target-group-arn arn:aws:elasticloadbalancing:us-east-1:account:targetgroup/tg-project-{project-id}/xxxxxxxxx

# Check Route 53 changes
aws route53 get-change --id CXXXXXXXXX

# Check ECS task logs
aws logs describe-log-groups --log-group-name-prefix "/ecs/project-{project-id}"
```

## Next Steps

1. **Auto-scaling**: Implement target tracking policies
2. **WAF Integration**: Add Web Application Firewall for security
3. **CDN**: Integrate CloudFront for global performance
4. **Monitoring**: Add custom metrics and dashboards
5. **Backup**: Implement automated backup strategies

## Cost Estimation

### Current vs. Optimized (100 projects, 20% average utilization)

**Current Approach:**

- ECS Fargate: $0.04048 × 2 vCPU × 24h × 100 projects = $194.30/day
- Public IPs: $0.005 × 100 = $0.50/day
- **Total: ~$194.80/day**

**Optimized Approach:**

- ECS Fargate (50% Spot): $0.02024 × 2 vCPU × 24h × 20 active = $19.43/day
- ALB: $0.0225 × 24 = $0.54/day
- **Total: ~$19.97/day**

**Savings: ~90% cost reduction**

This optimization transforms your platform into a production-ready, scalable hosting solution with enterprise-grade features and significant cost savings.
