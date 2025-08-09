#!/bin/bash
set -e

echo "🚀 Deploying ECS Container infrastructure..."

# Configuration
AWS_REGION=${AWS_REGION:-us-east-1}
STACK_NAME="project-container"
VPC_ID=${VPC_ID}
SUBNET_IDS=${SUBNET_IDS}

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check required environment variables
check_env_vars() {
    print_status "Checking environment variables..."
    
    required_vars=(
        "AWS_ACCESS_KEY_ID"
        "AWS_SECRET_ACCESS_KEY"
        "VPC_ID"
        "SUBNET_IDS"
        "BACKEND_URL"
    )
    
    for var in "${required_vars[@]}"; do
        if [ -z "${!var}" ]; then
            print_error "Missing required environment variable: $var"
            exit 1
        fi
    done
    
    print_status "All required environment variables are set"
}

# Create ECR repository
create_ecr_repository() {
    print_status "Creating ECR repository..."
    
    aws ecr create-repository \
        --repository-name project-container \
        --region $AWS_REGION \
        --image-scanning-configuration scanOnPush=true \
        --encryption-configuration encryptionType=AES256 || true
    
    # Get repository URI
    ECR_REPO_URI=$(aws ecr describe-repositories \
        --repository-names project-container \
        --region $AWS_REGION \
        --query 'repositories[0].repositoryUri' \
        --output text)
    
    print_status "ECR repository URI: $ECR_REPO_URI"
}

# Build and push Docker image
build_and_push_image() {
    print_status "Building Docker image..."
    
    # Get ECR login token
    aws ecr get-login-password --region $AWS_REGION | \
        docker login --username AWS --password-stdin $ECR_REPO_URI
    
    # Build image
    docker build -t project-container:latest docker/project-container/
    
    # Tag image
    docker tag project-container:latest $ECR_REPO_URI:latest
    
    # Push image
    print_status "Pushing image to ECR..."
    docker push $ECR_REPO_URI:latest
    
    print_status "Docker image pushed successfully"
}

# Create secrets in AWS Secrets Manager
create_secrets() {
    print_status "Creating secrets in AWS Secrets Manager..."
    
    # Create backend URL secret
    aws secretsmanager create-secret \
        --name backend-url \
        --description "Backend URL for project containers" \
        --secret-string "{\"url\":\"$BACKEND_URL\"}" \
        --region $AWS_REGION || true
    
    print_status "Secrets created successfully"
}

# Deploy CloudFormation stack
deploy_cloudformation() {
    print_status "Deploying CloudFormation stack..."
    
    # Deploy CloudFormation stack
    aws cloudformation deploy \
        --template-file aws/cloudformation-container.yml \
        --stack-name $STACK_NAME \
        --parameter-overrides \
            VpcId=$VPC_ID \
            SubnetIds=$SUBNET_IDS \
        --capabilities CAPABILITY_NAMED_IAM \
        --region $AWS_REGION
    
    print_status "CloudFormation stack deployed successfully"
}

# Get stack outputs
get_stack_outputs() {
    print_status "Getting stack outputs..."
    
    # Get ECS cluster name
    ECS_CLUSTER_NAME=$(aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $AWS_REGION \
        --query 'Stacks[0].Outputs[?OutputKey==`ECSClusterName`].OutputValue' \
        --output text)
    
    # Get task definition ARN
    TASK_DEFINITION_ARN=$(aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $AWS_REGION \
        --query 'Stacks[0].Outputs[?OutputKey==`TaskDefinitionArn`].OutputValue' \
        --output text)
    
    # Get security group ID
    SECURITY_GROUP_ID=$(aws cloudformation describe-stacks \
        --stack-name $STACK_NAME \
        --region $AWS_REGION \
        --query 'Stacks[0].Outputs[?OutputKey==`SecurityGroupId`].OutputValue' \
        --output text)
    
    print_status "ECS Cluster Name: $ECS_CLUSTER_NAME"
    print_status "Task Definition ARN: $TASK_DEFINITION_ARN"
    print_status "Security Group ID: $SECURITY_GROUP_ID"
    
    # Save outputs to .env file
    cat > .env.ecs-container << EOF
# ECS Container Configuration
AWS_ECS_CLUSTER_NAME=$ECS_CLUSTER_NAME
AWS_ECS_TASK_DEFINITION_ARN=$TASK_DEFINITION_ARN
AWS_SUBNET_ID=$(echo $SUBNET_IDS | cut -d',' -f1)
AWS_SECURITY_GROUP_ID=$SECURITY_GROUP_ID
AWS_ECR_REPOSITORY_URI=$ECR_REPO_URI
BACKEND_URL=$BACKEND_URL
CLI_TOOL_REPO=${CLI_TOOL_REPO:-your-org/pretty-cli}
EOF
    
    print_status "Environment variables saved to .env.ecs-container"
}

# Test deployment
test_deployment() {
    print_status "Testing deployment..."
    
    # Wait for stack to be ready
    aws cloudformation wait stack-create-complete \
        --stack-name $STACK_NAME \
        --region $AWS_REGION
    
    print_status "Stack deployment completed successfully!"
    
    # Test ECS cluster
    CLUSTER_STATUS=$(aws ecs describe-clusters \
        --clusters $ECS_CLUSTER_NAME \
        --region $AWS_REGION \
        --query 'clusters[0].status' \
        --output text)
    
    if [ "$CLUSTER_STATUS" = "ACTIVE" ]; then
        print_status "ECS cluster is active"
    else
        print_error "ECS cluster is not active"
        exit 1
    fi
}

# Main deployment flow
main() {
    print_status "Starting ECS Container deployment..."
    
    check_env_vars
    create_ecr_repository
    build_and_push_image
    create_secrets
    deploy_cloudformation
    get_stack_outputs
    test_deployment
    
    print_status "🎉 Deployment completed successfully!"
    print_status "Your ECS Container infrastructure is ready for project building"
    print_status "Update your .env file with the variables from .env.ecs-container"
}

# Run main function
main "$@" 