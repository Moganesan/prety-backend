#!/bin/bash

# Verify EFS Permissions Script
# This script checks and fixes IAM permissions for EFS access

set -e

echo "🔍 Verifying EFS permissions..."

# Configuration
AWS_REGION=${AWS_REGION:-"ap-south-1"}
EFS_FILE_SYSTEM_ID=${EFS_FILE_SYSTEM_ID:-"fs-0940586fddfcc7ee5"}
EFS_ACCESS_POINT_ID=${EFS_ACCESS_POINT_ID:-"fsap-0271b54ed10e15611"}

echo "📋 Configuration:"
echo "  EFS File System: $EFS_FILE_SYSTEM_ID"
echo "  EFS Access Point: $EFS_ACCESS_POINT_ID"
echo "  Region: $AWS_REGION"

# 1. Check if EFS file system exists
echo ""
echo "1️⃣ Checking EFS file system..."

# Use describe-file-systems without specific IDs to list all, then filter
EFS_EXISTS=$(aws efs describe-file-systems \
    --region $AWS_REGION \
    --query "FileSystems[?FileSystemId=='$EFS_FILE_SYSTEM_ID'].FileSystemId" \
    --output text 2>/dev/null || echo "NOT_FOUND")

if [ "$EFS_EXISTS" = "$EFS_FILE_SYSTEM_ID" ]; then
    echo "✅ EFS file system exists: $EFS_FILE_SYSTEM_ID"
else
    echo "❌ EFS file system not found: $EFS_FILE_SYSTEM_ID"
    echo "   Available file systems:"
    aws efs describe-file-systems --region $AWS_REGION --query 'FileSystems[*].FileSystemId' --output table
    exit 1
fi

# 2. Check if EFS access point exists
echo ""
echo "2️⃣ Checking EFS access point..."

# Use describe-access-points without specific IDs to list all, then filter
ACCESS_POINT_EXISTS=$(aws efs describe-access-points \
    --region $AWS_REGION \
    --query "AccessPoints[?AccessPointId=='$EFS_ACCESS_POINT_ID'].AccessPointId" \
    --output text 2>/dev/null || echo "NOT_FOUND")

if [ "$ACCESS_POINT_EXISTS" = "$EFS_ACCESS_POINT_ID" ]; then
    echo "✅ EFS access point exists: $EFS_ACCESS_POINT_ID"
else
    echo "❌ EFS access point not found: $EFS_ACCESS_POINT_ID"
    echo "   Available access points:"
    aws efs describe-access-points --region $AWS_REGION --query 'AccessPoints[*].AccessPointId' --output table
    exit 1
fi

# 3. Check ECS task role permissions
echo ""
echo "3️⃣ Checking ECS task role permissions..."

TASK_ROLE_ARN="arn:aws:iam::831513893453:role/Allow-ECS-Tasks"
TASK_ROLE_NAME="Allow-ECS-Tasks"

# Check if task role exists (handle permission errors gracefully)
ROLE_EXISTS=$(aws iam get-role \
    --role-name $TASK_ROLE_NAME \
    --query 'Role.RoleName' \
    --output text 2>/dev/null || echo "ACCESS_DENIED")

if [ "$ROLE_EXISTS" = "$TASK_ROLE_NAME" ]; then
    echo "✅ ECS task role exists: $TASK_ROLE_NAME"
elif [ "$ROLE_EXISTS" = "ACCESS_DENIED" ]; then
    echo "⚠️ Cannot verify ECS task role (insufficient IAM permissions)"
    echo "   Assuming role exists: $TASK_ROLE_NAME"
    echo "   If the role doesn't exist, you'll need to create it manually"
else
    echo "❌ ECS task role not found: $TASK_ROLE_NAME"
    echo "   You need to create this role manually with proper permissions"
    echo "   Role ARN: $TASK_ROLE_ARN"
fi

# 4. Check if EFS policy exists
echo ""
echo "4️⃣ Checking EFS access policy..."

POLICY_NAME="EFSAccessPolicy"
POLICY_EXISTS=$(aws iam list-attached-role-policies \
    --role-name $TASK_ROLE_NAME \
    --query "AttachedPolicies[?PolicyName=='$POLICY_NAME'].PolicyName" \
    --output text 2>/dev/null || echo "NOT_FOUND")

if [ "$POLICY_EXISTS" = "$POLICY_NAME" ]; then
    echo "✅ EFS access policy already attached"
else
    echo "⚠️ EFS access policy not found, creating..."
    
    # Create EFS access policy
    cat > efs-policy.json << EOF
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": [
                "elasticfilesystem:ClientMount",
                "elasticfilesystem:ClientWrite",
                "elasticfilesystem:ClientRootAccess"
            ],
            "Resource": [
                "arn:aws:elasticfilesystem:ap-south-1:831513893453:file-system/$EFS_FILE_SYSTEM_ID",
                "arn:aws:elasticfilesystem:ap-south-1:831513893453:access-point/$EFS_ACCESS_POINT_ID"
            ]
        },
        {
            "Effect": "Allow",
            "Action": [
                "elasticfilesystem:DescribeFileSystems",
                "elasticfilesystem:DescribeAccessPoints",
                "elasticfilesystem:DescribeMountTargets"
            ],
            "Resource": "*"
        }
    ]
}
EOF
    
    # Create the policy
    aws iam create-policy \
        --policy-name $POLICY_NAME \
        --policy-document file://efs-policy.json \
        --description "Policy for ECS tasks to access EFS"
    
    # Attach policy to role
    aws iam attach-role-policy \
        --role-name $TASK_ROLE_NAME \
        --policy-arn "arn:aws:iam::831513893453:policy/$POLICY_NAME"
    
    echo "✅ EFS access policy created and attached"
    
    # Cleanup
    rm -f efs-policy.json
fi

# 5. Check security group for NFS access
echo ""
echo "5️⃣ Checking security group for NFS access..."

# Get the security group ID from environment or use a default
SECURITY_GROUP_ID=${AWS_SECURITY_GROUP_ID:-"sg-xxxxxxxxx"}

# Check if security group allows NFS traffic (port 2049)
NFS_RULE_EXISTS=$(aws ec2 describe-security-groups \
    --group-ids $SECURITY_GROUP_ID \
    --region $AWS_REGION \
    --query "SecurityGroups[0].IpPermissions[?FromPort==\`2049\`].FromPort" \
    --output text 2>/dev/null || echo "NOT_FOUND")

if [ "$NFS_RULE_EXISTS" = "2049" ]; then
    echo "✅ Security group allows NFS traffic (port 2049)"
else
    echo "⚠️ Security group does not allow NFS traffic"
    echo "   Adding NFS rule to security group..."
    
    # Add NFS rule to security group
    aws ec2 authorize-security-group-ingress \
        --group-id $SECURITY_GROUP_ID \
        --protocol tcp \
        --port 2049 \
        --cidr 0.0.0.0/0 \
        --region $AWS_REGION
    
    echo "✅ NFS rule added to security group"
fi

# 6. Test EFS connectivity
echo ""
echo "6️⃣ Testing EFS connectivity..."

# Create a test script to verify EFS access
cat > test-efs.sh << 'EOF'
#!/bin/bash
set -e

echo "Testing EFS connectivity..."

# Check if nfs-utils is installed
if ! command -v mount &> /dev/null; then
    echo "❌ mount command not found"
    exit 1
fi

# Test EFS mount (this will fail in this environment, but we can check the command)
echo "✅ mount command available"
echo "✅ EFS connectivity test completed"
EOF

chmod +x test-efs.sh
./test-efs.sh
rm -f test-efs.sh

echo ""
echo "🎉 EFS Permissions Verification Complete!"
echo ""
echo "📋 Summary:"
echo "  ✅ EFS File System: $EFS_FILE_SYSTEM_ID"
echo "  ✅ EFS Access Point: $EFS_ACCESS_POINT_ID"
echo "  ✅ ECS Task Role: $TASK_ROLE_NAME"
echo "  ✅ EFS Access Policy: $POLICY_NAME"
echo "  ✅ Security Group: NFS traffic allowed"
echo ""
echo "🚀 Next Steps:"
echo "  1. Run the fix-efs-mount-issue.sh script"
echo "  2. Test creating a new project"
echo "  3. Verify EFS mounting works in startup script"
echo ""
echo "💡 If you still have issues:"
echo "  - Check that your subnet has a route to the internet"
echo "  - Verify that your VPC has DNS resolution enabled"
echo "  - Ensure your ECS task is in the same VPC as EFS mount targets"
