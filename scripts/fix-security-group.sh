#!/bin/bash

echo "🔧 Security Group Fix Script"
echo "============================"

# Configuration - Update these values
SECURITY_GROUP_ID="sg-xxxxxxxxx"  # Replace with your security group ID
PORT="3000"

echo ""
echo "📊 Configuration:"
echo "  Security Group ID: $SECURITY_GROUP_ID"
echo "  Port: $PORT"

echo ""
echo "🔍 Current security group rules:"
aws ec2 describe-security-groups \
    --group-ids $SECURITY_GROUP_ID \
    --query 'SecurityGroups[0].IpPermissions[?FromPort==`'$PORT'`]' \
    --output table

echo ""
echo "🔧 Adding inbound rule for port $PORT..."

# Add inbound rule for port 3000
aws ec2 authorize-security-group-ingress \
    --group-id $SECURITY_GROUP_ID \
    --protocol tcp \
    --port $PORT \
    --cidr 0.0.0.0/0

if [ $? -eq 0 ]; then
    echo "✅ Successfully added inbound rule for port $PORT"
else
    echo "❌ Failed to add inbound rule"
    echo "   This might be because the rule already exists"
fi

echo ""
echo "🔍 Updated security group rules:"
aws ec2 describe-security-groups \
    --group-ids $SECURITY_GROUP_ID \
    --query 'SecurityGroups[0].IpPermissions[?FromPort==`'$PORT'`]' \
    --output table

echo ""
echo "📋 Next Steps:"
echo "1. Test your container access: ./scripts/check-container-access.sh"
echo "2. If still not working, check ECS task definition port mappings"
echo "3. Verify container is actually listening on port 3000"
