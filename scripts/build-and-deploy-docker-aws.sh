#!/bin/bash
# Exit immediately if a command exits with a non-zero status
set -e

# Log in to AWS ECR using the specified region and account
aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin 831513893453.dkr.ecr.ap-south-1.amazonaws.com

# Convert the startup.sh script to Unix line endings (important for Linux containers)
dos2unix docker/project-container/startup.sh

# Build the Docker image for linux/amd64 platform using buildx
docker buildx build --platform linux/amd64 -t docker/project-container/pretty-deployments:latest .

# Tag the built image with the ECR repository URI
docker tag docker/project-container/pretty-deployments:latest 831513893453.dkr.ecr.ap-south-1.amazonaws.com/pretty-deployments:latest

# Push the tagged image to AWS ECR
docker push 831513893453.dkr.ecr.ap-south-1.amazonaws.com/pretty-deployments:latest