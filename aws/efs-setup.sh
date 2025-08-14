#!/bin/bash

# EFS Setup Script for Persistent Storage
# This script creates an EFS file system and access points for project storage

set -e

# Configuration
REGION="us-east-1"
VPC_ID="vpc-xxxxxxxxx"  # Replace with your VPC ID
SUBNET_IDS=("subnet-xxxxxxxxx" "subnet-yyyyyyyyy")  # Replace with your subnet IDs
SECURITY_GROUP_ID="sg-xxxxxxxxx"  # Replace with your security group ID

echo "🚀 Setting up EFS for persistent project storage..."

# 1. Create EFS File System
echo "📁 Creating EFS File System..."
EFS_ID=$(aws efs create-file-system \
  --region $REGION \
  --performance-mode generalPurpose \
  --throughput-mode bursting \
  --encrypted \
  --tags Key=Name,Value=prety-projects-storage \
  --query 'FileSystemId' \
  --output text)

echo "✅ EFS File System created: $EFS_ID"

# 2. Create Access Point for project storage
echo "🔐 Creating EFS Access Point..."
ACCESS_POINT_ID=$(aws efs create-access-point \
  --region $REGION \
  --file-system-id $EFS_ID \
  --posix-user Uid=1001,Gid=1001 \
  --root-directory "Path=/projects,CreationInfo={OwnerUid=1001,OwnerGid=1001,Permissions=755}" \
  --query 'AccessPointId' \
  --output text)

echo "✅ EFS Access Point created: $ACCESS_POINT_ID"

# 3. Create Mount Targets in each subnet
echo "📍 Creating Mount Targets..."
for SUBNET_ID in "${SUBNET_IDS[@]}"; do
  echo "Creating mount target in subnet: $SUBNET_ID"
  
  MOUNT_TARGET_ID=$(aws efs create-mount-target \
    --region $REGION \
    --file-system-id $EFS_ID \
    --subnet-id $SUBNET_ID \
    --security-groups $SECURITY_GROUP_ID \
    --query 'MountTargetId' \
    --output text)
  
  echo "✅ Mount Target created: $MOUNT_TARGET_ID"
done

# 4. Wait for mount targets to be available
echo "⏳ Waiting for mount targets to be available..."
aws efs wait mount-target-available \
  --region $REGION \
  --mount-target-ids $(aws efs describe-mount-targets \
    --region $REGION \
    --file-system-id $EFS_ID \
    --query 'MountTargets[].MountTargetId' \
    --output text)

echo "✅ All mount targets are available"

# 5. Create security group rules for EFS
echo "🔒 Configuring security group for EFS..."
aws ec2 authorize-security-group-ingress \
  --region $REGION \
  --group-id $SECURITY_GROUP_ID \
  --protocol tcp \
  --port 2049 \
  --source-group $SECURITY_GROUP_ID

echo "✅ Security group configured for EFS"

# 6. Output configuration
echo ""
echo "🎉 EFS Setup Complete!"
echo ""
echo "📋 Configuration Details:"
echo "EFS File System ID: $EFS_ID"
echo "EFS Access Point ID: $ACCESS_POINT_ID"
echo "Region: $REGION"
echo ""
echo "📝 Add these to your environment variables:"
echo "export EFS_FILE_SYSTEM_ID=$EFS_ID"
echo "export EFS_ACCESS_POINT_ID=$ACCESS_POINT_ID"
echo ""
echo "📁 EFS Structure:"
echo "  /projects/                    # EFS root"
echo "  └── project-{id}/            # Each project gets its own directory"
echo "      └── template/            # Container mounts this as /app/project"
echo ""
echo "🔧 Next steps:"
echo "1. Update ECS Task Definition to mount EFS"
echo "2. Update Dockerfile to use EFS mount point"
echo "3. Test EFS connectivity from containers"
