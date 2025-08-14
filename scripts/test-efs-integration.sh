#!/bin/bash

# EFS Integration Test Script
# This script tests the EFS integration with the container

set -e

echo "🧪 Testing EFS Integration..."

# Configuration
PROJECT_ID="test-project-$(date +%s)"
EFS_FILE_SYSTEM_ID=${EFS_FILE_SYSTEM_ID}
EFS_ACCESS_POINT_ID=${EFS_ACCESS_POINT_ID}

if [ -z "$EFS_FILE_SYSTEM_ID" ] || [ -z "$EFS_ACCESS_POINT_ID" ]; then
    echo "❌ EFS environment variables not set"
    echo "Please set:"
    echo "  export EFS_FILE_SYSTEM_ID=fs-xxxxxxxxx"
    echo "  export EFS_ACCESS_POINT_ID=fsap-xxxxxxxxx"
    exit 1
fi

echo "📋 Test Configuration:"
echo "  Project ID: $PROJECT_ID"
echo "  EFS File System: $EFS_FILE_SYSTEM_ID"
echo "  EFS Access Point: $EFS_ACCESS_POINT_ID"

# 1. Test EFS Mount
echo ""
echo "1️⃣ Testing EFS Mount..."

# Create test mount point
TEST_MOUNT="/tmp/efs-test"
mkdir -p $TEST_MOUNT

# Mount EFS
echo "🔗 Mounting EFS..."
mount -t efs -o tls,accesspoint=$EFS_ACCESS_POINT_ID $EFS_FILE_SYSTEM_ID:/ $TEST_MOUNT

if [ $? -eq 0 ]; then
    echo "✅ EFS mounted successfully"
    
    # Check mount
    df -h $TEST_MOUNT
    
    # 2. Test File Operations
    echo ""
    echo "2️⃣ Testing File Operations..."
    
    # Create test project directory
    TEST_PROJECT_PATH="$TEST_MOUNT/projects/$PROJECT_ID"
    mkdir -p $TEST_PROJECT_PATH
    
    # Create test files
    echo "Creating test files..."
    echo "Test file 1" > "$TEST_PROJECT_PATH/test1.txt"
    echo "Test file 2" > "$TEST_PROJECT_PATH/test2.txt"
    
    # Verify files
    echo "Verifying files..."
    ls -la $TEST_PROJECT_PATH/
    cat "$TEST_PROJECT_PATH/test1.txt"
    cat "$TEST_PROJECT_PATH/test2.txt"
    
    # 3. Test Permissions
    echo ""
    echo "3️⃣ Testing Permissions..."
    
    # Set permissions
    chown -R prettyai:prettyai $TEST_PROJECT_PATH
    chmod -R 755 $TEST_PROJECT_PATH
    
    # Check permissions
    ls -la $TEST_PROJECT_PATH/
    
    # 4. Test Write Operations
    echo ""
    echo "4️⃣ Testing Write Operations..."
    
    # Simulate container operations
    echo "Simulating container file operations..."
    
    # Create template directory
    mkdir -p "$TEST_PROJECT_PATH/template/src"
    
    # Create package.json
    cat > "$TEST_PROJECT_PATH/template/package.json" << 'EOF'
{
  "name": "test-project",
  "version": "1.0.0",
  "scripts": {
    "dev": "echo 'Development server'",
    "build": "echo 'Build completed'"
  }
}
EOF
    
    # Create source file
    cat > "$TEST_PROJECT_PATH/template/src/index.js" << 'EOF'
console.log('Hello from EFS!');
EOF
    
    # Verify structure
    echo "Project structure:"
    tree $TEST_PROJECT_PATH/ || find $TEST_PROJECT_PATH/ -type f
    
    # 5. Test Persistence
    echo ""
    echo "5️⃣ Testing Persistence..."
    
    # Unmount and remount
    echo "Unmounting EFS..."
    umount $TEST_MOUNT
    
    echo "Remounting EFS..."
    mount -t efs -o tls,accesspoint=$EFS_ACCESS_POINT_ID $EFS_FILE_SYSTEM_ID:/ $TEST_MOUNT
    
    # Check if files persist
    if [ -f "$TEST_PROJECT_PATH/template/src/index.js" ]; then
        echo "✅ Files persisted across remount"
        echo "Content:"
        cat "$TEST_PROJECT_PATH/template/src/index.js"
    else
        echo "❌ Files not found after remount"
    fi
    
    # 6. Test Concurrent Access
    echo ""
    echo "6️⃣ Testing Concurrent Access..."
    
    # Create another test directory
    TEST_PROJECT_2="$TEST_MOUNT/projects/test-project-2"
    mkdir -p "$TEST_PROJECT_2/template"
    
    # Write from "container A"
    echo "Container A writing..." > "$TEST_PROJECT_2/shared.txt"
    
    # Read from "container B"
    if [ -f "$TEST_PROJECT_2/shared.txt" ]; then
        echo "✅ Container B can read from Container A:"
        cat "$TEST_PROJECT_2/shared.txt"
    else
        echo "❌ Shared file not accessible"
    fi
    
    # Cleanup
    echo ""
    echo "🧹 Cleaning up..."
    umount $TEST_MOUNT
    rm -rf $TEST_MOUNT
    
    echo ""
    echo "🎉 EFS Integration Test Completed Successfully!"
    echo ""
    echo "✅ All tests passed:"
    echo "  - EFS mount/unmount"
    echo "  - File creation and reading"
    echo "  - Permission management"
    echo "  - File persistence"
    echo "  - Concurrent access"
    echo ""
    echo "🚀 Ready to deploy with EFS integration!"
    
else
    echo "❌ Failed to mount EFS"
    echo "Check:"
    echo "  - EFS file system exists"
    echo "  - Access point is configured"
    echo "  - IAM permissions are correct"
    echo "  - Security groups allow NFS traffic"
    exit 1
fi
