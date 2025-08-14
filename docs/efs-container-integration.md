# EFS Container Integration Guide

## Overview

This document explains how EFS (Elastic File System) is integrated with containers for real-time file storage.

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    EFS File System                          │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ /projects/                                          │   │
│  │ ├── project-123/                                    │   │
│  │ │   └── template/                                   │   │
│  │ │       ├── src/                                    │   │
│  │ │       ├── package.json                            │   │
│  │ │       └── dist/                                   │   │
│  │ └── project-456/                                    │   │
│  │     └── template/                                   │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
                              │
                              │ NFS Mount
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    ECS Container                           │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ /app/project/ (EFS Mount Point)                     │   │
│  │ └── template/                                       │   │
│  │     ├── src/                                        │   │
│  │     ├── package.json                                │   │
│  │     └── dist/                                       │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

## Step-by-Step Configuration

### 1. EFS File System Setup

```bash
# Create EFS File System
aws efs create-file-system \
  --performance-mode generalPurpose \
  --throughput-mode bursting \
  --encrypted \
  --tags Key=Name,Value=prety-projects-storage

# Output: fs-xxxxxxxxx
```

### 2. EFS Access Point Configuration

```bash
# Create Access Point for project storage
aws efs create-access-point \
  --file-system-id fs-xxxxxxxxx \
  --posix-user Uid=1001,Gid=1001 \
  --root-directory "Path=/projects,CreationInfo={OwnerUid=1001,OwnerGid=1001,Permissions=755}"

# Output: fsap-xxxxxxxxx
```

**What this does:**
- Creates `/projects` directory in EFS
- Sets ownership to UID/GID 1001 (prettyai user)
- Sets permissions to 755 (readable/writable by owner)
- Each project gets its own subdirectory in EFS

### 3. ECS Task Definition Configuration

```json
{
  "volumes": [
    {
      "name": "project-storage",
      "efsVolumeConfiguration": {
        "fileSystemId": "fs-xxxxxxxxx",
        "rootDirectory": "/",
        "transitEncryption": "ENABLED",
        "authorizationConfig": {
          "iam": "ENABLED",
          "accessPointId": "fsap-xxxxxxxxx"
        }
      }
    }
  ],
  "containerDefinitions": [
    {
      "mountPoints": [
        {
          "sourceVolume": "project-storage",
          "containerPath": "/app/project",
          "readOnly": false
        }
      ]
    }
  ]
}
```

**What this does:**
- `sourceVolume`: References the EFS volume definition
- `containerPath`: Where EFS appears inside the container
- `readOnly: false`: Container can read and write to EFS

### 4. Container Startup Process

When a container starts:

```bash
# 1. ECS automatically mounts EFS to /app/project
# 2. Container sees EFS as a normal directory
# 3. All file operations go directly to EFS

# Inside container:
ls -la /app/project/
# Shows EFS contents as if it's local storage
```

## Real-Time File Operations

### File Creation
```bash
# User creates a file via IDE
echo "console.log('Hello World');" > /app/project/template/src/index.js

# What happens:
# 1. Container writes to /app/project/template/src/index.js
# 2. EFS immediately persists this to the file system
# 3. File is available to all containers that mount this EFS
```

### File Reading
```bash
# User reads a file via IDE
cat /app/project/template/src/index.js

# What happens:
# 1. Container reads from EFS mount point
# 2. EFS provides real-time access to the file
# 3. No caching delays - immediate access
```

### File Updates
```bash
# User updates a file via IDE
echo "console.log('Updated content');" > /app/project/template/src/index.js

# What happens:
# 1. Container writes new content to EFS
# 2. EFS immediately updates the file
# 3. Changes are persistent and available to all containers
```

## Container Restart Scenario

### Before Restart
```bash
# Container A has files in EFS
/app/project/template/src/index.js  # "Hello World"
/app/project/template/package.json  # Project config
```

### Container Restart
```bash
# Container A stops
# EFS data remains intact (persistent storage)
```

### After Restart
```bash
# Container B starts with same EFS mount
/app/project/template/src/index.js  # Still "Hello World"
/app/project/template/package.json  # Still project config

# No data loss - everything preserved
```

## Multiple Container Access

```bash
# Container A writes a file
echo "Data from Container A" > /app/project/template/shared.txt

# Container B can immediately read it
cat /app/project/template/shared.txt  # "Data from Container A"

# Real-time sharing across containers
```

## Performance Characteristics

### Latency
- **Local operations**: ~1-5ms
- **EFS operations**: ~10-50ms
- **S3 operations**: ~100-500ms

### Throughput
- **EFS**: Up to 3GB/s for file system
- **S3**: Up to 5GB/s for single object

### Concurrent Access
- **EFS**: Unlimited concurrent reads, limited concurrent writes
- **S3**: Unlimited concurrent access

## Security Configuration

### IAM Permissions
```json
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
        "arn:aws:elasticfilesystem:ap-south-1:831513893453:file-system/*",
        "arn:aws:elasticfilesystem:ap-south-1:831513893453:access-point/*"
      ]
    }
  ]
}
```

### Encryption
- **Transit encryption**: Enabled (TLS 1.2)
- **At-rest encryption**: Enabled (AES-256)
- **Access point**: IAM-based access control

## Monitoring and Troubleshooting

### Check EFS Mount
```bash
# Inside container
df -h /app/project
# Should show EFS mount point

ls -la /app/project/
# Should show project directories
```

### Check EFS Performance
```bash
# Monitor EFS metrics
aws cloudwatch get-metric-statistics \
  --namespace AWS/EFS \
  --metric-name ClientConnections \
  --dimensions Name=FileSystemId,Value=fs-xxxxxxxxx \
  --start-time 2024-01-15T00:00:00Z \
  --end-time 2024-01-15T23:59:59Z \
  --period 300 \
  --statistics Average
```

### Common Issues

#### Issue: EFS not mounting
```bash
# Check IAM permissions
aws iam get-role-policy --role-name ecsTaskRole --policy-name EFSAccessPolicy

# Check security groups
aws ec2 describe-security-groups --group-ids sg-xxxxxxxxx
```

#### Issue: Permission denied
```bash
# Check access point configuration
aws efs describe-access-points --access-point-id fsap-xxxxxxxxx

# Check file permissions
ls -la /app/project/
```

## Best Practices

### 1. Directory Structure
```bash
/app/project/
└── template/              # Single project template
    ├── src/              # Source code
    ├── package.json      # Dependencies
    ├── dist/             # Build output
    └── logs/             # Application logs
```

### 2. File Permissions
```bash
# Set correct permissions
chown -R prettyai:prettyai /app/project/
chmod -R 755 /app/project/
```

### 3. Performance Optimization
```bash
# Use appropriate file sizes
# Avoid too many small files
# Use batch operations when possible
```

### 4. Monitoring
```bash
# Monitor EFS usage
# Set up CloudWatch alarms
# Track performance metrics
```

## Cost Optimization

### EFS Costs
- **Storage**: $0.30/GB/month
- **I/O**: $0.00001 per request
- **Throughput**: $0.89/GB/month (if using provisioned)

### Optimization Strategies
- **Lifecycle policies**: Move old projects to S3
- **Compression**: Compress large files
- **Cleanup**: Remove unused projects
- **Monitoring**: Track usage patterns
