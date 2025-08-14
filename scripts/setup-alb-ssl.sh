#!/bin/bash

echo "🔒 ALB SSL Setup Script"
echo "======================="

# Configuration
DOMAIN="project-cme8fz1u60001itf4pj2r0994.prettyai.dev"
WILDCARD_DOMAIN="*.prettyai.dev"
VPC_ID="vpc-xxxxxxxxx"  # Replace with your VPC ID
SUBNET_IDS="subnet-xxxxxxxxx,subnet-yyyyyyyyy"  # Replace with your subnet IDs
SECURITY_GROUP_ID="sg-xxxxxxxxx"  # Replace with your security group ID

echo ""
echo "📊 Configuration:"
echo "  Domain: $DOMAIN"
echo "  Wildcard Domain: $WILDCARD_DOMAIN"
echo "  VPC ID: $VPC_ID"

echo ""
echo "🔧 Setting up Application Load Balancer with SSL..."

# 1. Create SSL Certificate in ACM
echo "🔐 Creating SSL certificate in ACM..."
CERT_ARN=$(aws acm request-certificate \
    --domain-name $WILDCARD_DOMAIN \
    --validation-method DNS \
    --query 'CertificateArn' \
    --output text)

echo "✅ Certificate ARN: $CERT_ARN"

# 2. Create Application Load Balancer
echo "🌐 Creating Application Load Balancer..."
ALB_ARN=$(aws elbv2 create-load-balancer \
    --name "pretty-projects-alb" \
    --subnets $SUBNET_IDS \
    --security-groups $SECURITY_GROUP_ID \
    --scheme internet-facing \
    --type application \
    --query 'LoadBalancers[0].LoadBalancerArn' \
    --output text)

echo "✅ ALB ARN: $ALB_ARN"

# 3. Create Target Group
echo "🎯 Creating Target Group..."
TARGET_GROUP_ARN=$(aws elbv2 create-target-group \
    --name "pretty-projects-tg" \
    --protocol HTTP \
    --port 3000 \
    --vpc-id $VPC_ID \
    --target-type ip \
    --health-check-path "/" \
    --health-check-interval-seconds 30 \
    --healthy-threshold-count 2 \
    --unhealthy-threshold-count 2 \
    --query 'TargetGroups[0].TargetGroupArn' \
    --output text)

echo "✅ Target Group ARN: $TARGET_GROUP_ARN"

# 4. Create HTTPS Listener
echo "🔒 Creating HTTPS Listener..."
HTTPS_LISTENER_ARN=$(aws elbv2 create-listener \
    --load-balancer-arn $ALB_ARN \
    --protocol HTTPS \
    --port 443 \
    --certificates CertificateArn=$CERT_ARN \
    --default-actions Type=forward,TargetGroupArn=$TARGET_GROUP_ARN \
    --query 'Listeners[0].ListenerArn' \
    --output text)

echo "✅ HTTPS Listener ARN: $HTTPS_LISTENER_ARN"

# 5. Create HTTP Listener (redirect to HTTPS)
echo "🔄 Creating HTTP Listener (redirect to HTTPS)..."
HTTP_LISTENER_ARN=$(aws elbv2 create-listener \
    --load-balancer-arn $ALB_ARN \
    --protocol HTTP \
    --port 80 \
    --default-actions Type=redirect,RedirectConfig='{Protocol=HTTPS,Port=443,StatusCode=HTTP_301}' \
    --query 'Listeners[0].ListenerArn' \
    --output text)

echo "✅ HTTP Listener ARN: $HTTP_LISTENER_ARN"

# 6. Get ALB DNS name
ALB_DNS=$(aws elbv2 describe-load-balancers \
    --load-balancer-arns $ALB_ARN \
    --query 'LoadBalancers[0].DNSName' \
    --output text)

echo ""
echo "✅ ALB Setup Complete!"
echo "🌐 ALB DNS Name: $ALB_DNS"
echo ""
echo "📋 Next Steps:"
echo "1. Update your Route 53 records to point to: $ALB_DNS"
echo "2. Wait for SSL certificate validation (check ACM console)"
echo "3. Update ECS service to register containers with target group"
echo "4. Test HTTPS access: https://$DOMAIN"
