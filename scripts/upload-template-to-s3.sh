#!/bin/bash

# Script to upload website templates to S3
# Usage: ./scripts/upload-template-to-s3.sh [template-name]

set -e

# Configuration
TEMPLATE_NAME=${1:-"vite-react-ts-template"}  # Template name from command line argument
S3_BUCKET="pretty-templates"  # Your S3 bucket name

echo "🚀 Uploading website template to S3..."

# Check if template directory exists
if [ ! -d "$TEMPLATE_NAME" ]; then
    echo "❌ Template directory not found: $TEMPLATE_NAME"
    echo "Please create or clone your template repository first:"
    echo "Example: git clone https://github.com/your-org/default-template.git"
    echo ""
    echo "Usage: ./scripts/upload-template-to-s3.sh [template-name]"
    exit 1
fi

# Check if S3 bucket exists
echo "📦 Checking S3 bucket: s3://$S3_BUCKET"
if aws s3 ls s3://$S3_BUCKET > /dev/null 2>&1; then
    echo "✅ S3 bucket exists: s3://$S3_BUCKET"
else
    echo "❌ S3 bucket does not exist: s3://$S3_BUCKET"
    echo "Please create the bucket first or update the S3_BUCKET variable in this script"
    exit 1
fi

# Package the template source code (no building needed)
echo "📦 Packaging template source code..."
cd $TEMPLATE_NAME

# Create a temporary directory for packaging
TEMP_DIR=$(mktemp -d)
cp -r * $TEMP_DIR/

# Create zip file
cd $TEMP_DIR
zip -r ../template.zip . > /dev/null
cd ..

# Upload to S3
S3_KEY="$TEMPLATE_NAME.zip"
echo "📤 Uploading to S3: s3://$S3_BUCKET/$S3_KEY"
aws s3 cp template.zip s3://$S3_BUCKET/$S3_KEY

# Clean up
rm -rf $TEMP_DIR template.zip

echo "✅ Template uploaded successfully!"
echo "S3 Location: s3://$S3_BUCKET/$S3_KEY"
echo ""
echo "📝 Add these environment variables to your .env file:"
echo "TEMPLATE_S3_BUCKET=$S3_BUCKET"
echo "TEMPLATE_S3_KEY=$S3_KEY"
echo ""
echo "🎯 You can now use this template in your ECS containers!"
