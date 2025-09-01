#!/bin/bash
# Exit immediately if a command exits with a non-zero status
set -e

echo "🔄 Building and deploying old-project (existing project restart) Docker image..."

# Log in to AWS ECR using the specified region and account
aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin 831513893453.dkr.ecr.ap-south-1.amazonaws.com

# Convert the startup script to Unix line endings (important for Linux containers)
dos2unix docker/old-project/startup-existing.sh

# Build the Docker image for linux/amd64 platform using buildx
echo "🔨 Building old-project Docker image..."
docker buildx build --platform linux/amd64 -t pretty-old-project:latest docker/old-project/

# Tag the built image with the ECR repository URI
echo "🏷️ Tagging old-project image for ECR..."
docker tag pretty-old-project:latest 831513893453.dkr.ecr.ap-south-1.amazonaws.com/pretty-old-project:latest

# Push the tagged image to AWS ECR
echo "📤 Pushing old-project image to ECR..."
docker push 831513893453.dkr.ecr.ap-south-1.amazonaws.com/pretty-old-project:latest

echo "✅ Old-project Docker image successfully built and deployed to ECR!"
echo "🔗 Image URI: 831513893453.dkr.ecr.ap-south-1.amazonaws.com/pretty-old-project:latest"
