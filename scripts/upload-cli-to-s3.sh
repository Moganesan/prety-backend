#!/bin/bash

# Script to upload Pretty CLI tool to S3
# Usage: ./scripts/upload-cli-to-s3.sh

set -e

# Configuration
CLI_TOOL_DIR="pretty-cli"  # Directory containing your CLI tool
S3_BUCKET="pretty-cli"  # Your S3 bucket name (with account ID for uniqueness)
S3_KEY="pretty-cli-v1.0.0.zip"  # S3 key for the CLI tool
AWS_REGION="ap-south-1"

echo "🚀 Uploading Pretty CLI tool to S3..."

# Check if CLI tool directory exists
if [ ! -d "$CLI_TOOL_DIR" ]; then
    echo "❌ CLI tool directory not found: $CLI_TOOL_DIR"
    echo "Please clone your CLI tool repository first:"
    echo "git clone https://github.com/Moganesan/pretty-cli/"
    exit 1
fi

# Check if S3 bucket exists
echo "📦 Checking S3 bucket: s3://$S3_BUCKET"
if aws s3 ls s3://$S3_BUCKET > /dev/null 2>&1; then
    echo "✅ S3 bucket exists: s3://$S3_BUCKET"
else
    echo "❌ S3 bucket does not exist: s3://$S3_BUCKET"
    echo "Please create the bucket first or update the S3_BUCKET variable in this script"
    echo "You can create it manually in the AWS console or run:"
    echo "aws s3 mb s3://$S3_BUCKET --region $AWS_REGION"
    exit 1
fi

# Build the CLI tool
echo "🔨 Building CLI tool..."
cd $CLI_TOOL_DIR
npm install
npm run build

# Create a temporary directory for packaging
echo "📦 Packaging CLI tool..."
TEMP_DIR=$(mktemp -d)
cp -r * $TEMP_DIR/

# Create zip file
cd $TEMP_DIR
zip -r ../cli-tool.zip . > /dev/null
cd ..

# Upload to S3
echo "📤 Uploading to S3: s3://$S3_BUCKET/$S3_KEY"
aws s3 cp cli-tool.zip s3://$S3_BUCKET/$S3_KEY --region $AWS_REGION

# Clean up
rm -rf $TEMP_DIR cli-tool.zip

echo "✅ CLI tool uploaded successfully!"
echo "S3 Location: s3://$S3_BUCKET/$S3_KEY"
echo ""
echo "📝 Add these environment variables to your .env file:"
echo "CLI_TOOL_S3_BUCKET=$S3_BUCKET"
echo "CLI_TOOL_S3_KEY=$S3_KEY"
