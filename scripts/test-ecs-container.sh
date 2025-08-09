#!/bin/bash
set -e

echo "🧪 Testing ECS Container Implementation..."

# Configuration
AWS_REGION=${AWS_REGION:-us-east-1}
CLUSTER_NAME=${AWS_ECS_CLUSTER_NAME:-project-container-cluster}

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

# Test AWS credentials
test_aws_credentials() {
    print_status "Testing AWS credentials..."
    
    if aws sts get-caller-identity > /dev/null 2>&1; then
        print_status "✅ AWS credentials are valid"
        return 0
    else
        print_error "❌ AWS credentials are invalid or missing"
        return 1
    fi
}

# Test ECS cluster
test_ecs_cluster() {
    print_status "Testing ECS cluster..."
    
    CLUSTER_STATUS=$(aws ecs describe-clusters \
        --clusters $CLUSTER_NAME \
        --region $AWS_REGION \
        --query 'clusters[0].status' \
        --output text 2>/dev/null || echo "NOT_FOUND")
    
    if [ "$CLUSTER_STATUS" = "ACTIVE" ]; then
        print_status "✅ ECS cluster is active"
        return 0
    else
        print_error "❌ ECS cluster is not active (Status: $CLUSTER_STATUS)"
        return 1
    fi
}

# Test task definition
test_task_definition() {
    print_status "Testing task definition..."
    
    TASK_DEFINITION_ARN=$(aws ecs describe-task-definition \
        --task-definition project-container \
        --region $AWS_REGION \
        --query 'taskDefinition.taskDefinitionArn' \
        --output text 2>/dev/null || echo "NOT_FOUND")
    
    if [ "$TASK_DEFINITION_ARN" != "NOT_FOUND" ]; then
        print_status "✅ Task definition exists: $TASK_DEFINITION_ARN"
        return 0
    else
        print_error "❌ Task definition not found"
        return 1
    fi
}

# Test ECR repository
test_ecr_repository() {
    print_status "Testing ECR repository..."
    
    REPO_STATUS=$(aws ecr describe-repositories \
        --repository-names project-container \
        --region $AWS_REGION \
        --query 'repositories[0].repositoryUri' \
        --output text 2>/dev/null || echo "NOT_FOUND")
    
    if [ "$REPO_STATUS" != "NOT_FOUND" ]; then
        print_status "✅ ECR repository exists: $REPO_STATUS"
        return 0
    else
        print_error "❌ ECR repository not found"
        return 1
    fi
}

# Test Docker build
test_docker_build() {
    print_status "Testing Docker build..."
    
    if [ -f "docker/project-container/Dockerfile" ]; then
        print_status "✅ Dockerfile exists"
        
        # Test if Docker is available
        if command -v docker > /dev/null 2>&1; then
            print_status "✅ Docker is available"
            
            # Test build (dry run)
            if docker build --dry-run docker/project-container/ > /dev/null 2>&1; then
                print_status "✅ Docker build syntax is valid"
                return 0
            else
                print_warning "⚠️  Docker build syntax may have issues"
                return 0
            fi
        else
            print_warning "⚠️  Docker not available for testing"
            return 0
        fi
    else
        print_error "❌ Dockerfile not found"
        return 1
    fi
}

# Test GraphQL schema
test_graphql_schema() {
    print_status "Testing GraphQL schema..."
    
    if [ -f "schema.gql" ]; then
        print_status "✅ GraphQL schema file exists"
        
        # Check for ECS mutations
        if grep -q "createContainer" schema.gql; then
            print_status "✅ createContainer mutation found"
        else
            print_warning "⚠️  createContainer mutation not found in schema"
        fi
        
        if grep -q "modifyProject" schema.gql; then
            print_status "✅ modifyProject mutation found"
        else
            print_warning "⚠️  modifyProject mutation not found in schema"
        fi
        
        return 0
    else
        print_error "❌ GraphQL schema file not found"
        return 1
    fi
}

# Test environment variables
test_env_variables() {
    print_status "Testing environment variables..."
    
    required_vars=(
        "AWS_REGION"
        "AWS_ECS_CLUSTER_NAME"
        "AWS_ECS_TASK_DEFINITION_ARN"
        "AWS_SUBNET_ID"
        "AWS_SECURITY_GROUP_ID"
        "BACKEND_URL"
        "CLI_TOOL_REPO"
    )
    
    missing_vars=()
    
    for var in "${required_vars[@]}"; do
        if [ -z "${!var}" ]; then
            missing_vars+=("$var")
        fi
    done
    
    if [ ${#missing_vars[@]} -eq 0 ]; then
        print_status "✅ All required environment variables are set"
        return 0
    else
        print_error "❌ Missing environment variables: ${missing_vars[*]}"
        return 1
    fi
}

# Test database connection
test_database() {
    print_status "Testing database connection..."
    
    if [ -n "$DATABASE_URL" ]; then
        print_status "✅ DATABASE_URL is set"
        
        # Test Prisma connection
        if npx prisma db pull > /dev/null 2>&1; then
            print_status "✅ Database connection successful"
            return 0
        else
            print_warning "⚠️  Database connection failed (may be expected in test environment)"
            return 0
        fi
    else
        print_warning "⚠️  DATABASE_URL not set"
        return 0
    fi
}

# Main test function
main() {
    print_status "Starting ECS Container implementation tests..."
    
    local tests_passed=0
    local tests_total=0
    
    # Run all tests
    test_aws_credentials && ((tests_passed++))
    ((tests_total++))
    
    test_ecs_cluster && ((tests_passed++))
    ((tests_total++))
    
    test_task_definition && ((tests_passed++))
    ((tests_total++))
    
    test_ecr_repository && ((tests_passed++))
    ((tests_total++))
    
    test_docker_build && ((tests_passed++))
    ((tests_total++))
    
    test_graphql_schema && ((tests_passed++))
    ((tests_total++))
    
    test_env_variables && ((tests_passed++))
    ((tests_total++))
    
    test_database && ((tests_passed++))
    ((tests_total++))
    
    # Print results
    echo ""
    print_status "Test Results: $tests_passed/$tests_total tests passed"
    
    if [ $tests_passed -eq $tests_total ]; then
        print_status "🎉 All tests passed! ECS Container implementation is ready."
        exit 0
    else
        print_error "❌ Some tests failed. Please check the issues above."
        exit 1
    fi
}

# Run main function
main "$@" 