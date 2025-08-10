#!/bin/bash
set -e

echo "🚀 Starting project container setup..."

# Get environment variables
PROJECT_ID=${PROJECT_ID}
USER_ID=${USER_ID}
TEMPLATE_S3_BUCKET=${TEMPLATE_S3_BUCKET}
TEMPLATE_S3_KEY=${TEMPLATE_S3_KEY}
CLI_TOOL_S3_BUCKET=${CLI_TOOL_S3_BUCKET}
CLI_TOOL_S3_KEY=${CLI_TOOL_S3_KEY}
PROMPT=${PROMPT}
PORT=${PORT:-3000}
BACKEND_URL=${BACKEND_URL}
AWS_REGION=${AWS_REGION}

# 1. Create a new GitHub repo using the API
GITHUB_TOKEN=${GITHUB_TOKEN}
REPO_NAME="project-$PROJECT_ID"
ORG=${ORG:-"pretty-developer"}
API_URL="https://api.github.com/orgs/$ORG/repos"

echo "Project ID: $PROJECT_ID"
echo "Template S3: s3://$TEMPLATE_S3_BUCKET/$TEMPLATE_S3_KEY"
echo "CLI Tool S3: s3://$CLI_TOOL_S3_BUCKET/$CLI_TOOL_S3_KEY"
echo "Prompt: $PROMPT"
echo "Port: $PORT"

# Create project directory
PROJECT_DIR="/app/projects/$PROJECT_ID"
mkdir -p $PROJECT_DIR
cd $PROJECT_DIR

# Download template from S3
echo "📥 Downloading template from S3..."
aws s3 cp s3://$TEMPLATE_S3_BUCKET/$TEMPLATE_S3_KEY template.zip

# Extract the template
echo "📦 Extracting template..."
unzip -q template.zip -d template
cd template

# Install project dependencies
echo "📦 Installing project dependencies..."
npm install

# Download and install CLI tool from S3
echo "🔧 Downloading CLI tool from S3..."
cd /app

# Download CLI tool from S3
aws s3 cp s3://$CLI_TOOL_S3_BUCKET/$CLI_TOOL_S3_KEY cli-tool.zip

# Extract the CLI tool
echo "📦 Extracting CLI tool..."
unzip -q cli-tool.zip -d cli-tool
cd cli-tool/pretty-cli

# Install CLI tool dependencies
echo "📦 Installing CLI tool dependencies..."
npm install

# Build CLI tool
echo "🔨 Building CLI tool..."
npm run build


# No global link; use npx for CLI tool

# Clean up downloaded files
rm -f /app/cli-tool.zip
rm -f $PROJECT_DIR/template.zip


# Go back to project directory
cd $PROJECT_DIR/template

# Run the CLI tool with the prompt using npx
echo "🤖 Running CLI tool with prompt..."
echo "Creating new project with: $PROMPT"
npx --prefix /app/cli-tool/pretty-cli pretty run "$PROMPT"

# Build the project and capture logs
echo "🔨 Building project..."
LOG_FILE="$PROJECT_DIR/startup.log"
exec > >(tee -a "$LOG_FILE") 2>&1

set +e
npm run build
BUILD_EXIT_CODE=$?
set -e

# If errors are found in the log, extract and send only error lines to the CLI tool
if grep -iq "error" "$LOG_FILE"; then
    echo "❌ Error found in logs, sending error lines to pretty CLI for auto-fix..."
    ERROR_LINES=$(grep -i "error" "$LOG_FILE" | tail -c 10000)
    npx --prefix /app/cli-tool/pretty-cli pretty run "fix this errors$ERROR_LINES"
else
    echo "✅ No errors found in logs. Skipping auto-fix."
fi

# Create repo
echo "🌐 Creating GitHub repository..."
REPO_RESPONSE=$(curl -s -H "Authorization: token $GITHUB_TOKEN" -d "{\"name\":\"$REPO_NAME\"}" $API_URL)
CLONE_URL=$(echo $REPO_RESPONSE | grep -oP '"clone_url":\s*"\K[^"]+')
if [ -z "$CLONE_URL" ]; then
    echo "❌ Failed to create GitHub repository. Response: $REPO_RESPONSE"
    exit 1
fi
echo "✅ Created GitHub repository: $REPO_NAME"

# 2. Initialize Git in the project directory
git init
git config user.name "Pretty AI Bot"
git config user.email "bot@prety.dev"

# 3. Add remote origin
git remote add origin $CLONE_URL

# 4. Commit and push
git add .
git commit -m "Initial commit from Pretty AI platform"
git branch -M main
git push -u origin main

# Serve static files from the build output (e.g., dist or build directory)
echo "🌐 Serving static files..."
# Install a static file server if not present (e.g., serve)
npm install -g serve
# Serve the build output directory (adjust 'dist' to your actual build output folder if needed)
serve -s dist -l $PORT &

# Wait for the server to start
echo "⏳ Waiting for static server to start..."
sleep 5

# Check if server is running
if curl -f http://localhost:$PORT > /dev/null 2>&1; then
    echo "✅ Static server is running on port $PORT"
    # Get the public IP (if available)
    PUBLIC_IP=$(curl -s http://169.254.169.254/latest/meta-data/public-ipv4 2>/dev/null || echo "")
    if [ -n "$PUBLIC_IP" ]; then
        PUBLIC_URL="http://$PUBLIC_IP:$PORT"
        echo "🌍 Public URL: $PUBLIC_URL"
    else
        echo "⚠️  Public IP not available"
    fi
    # Update project status in backend - CONTAINER IS NOW RUNNING
    # echo "📤 Updating project status to RUNNING..."
    # curl -X POST "$BACKEND_URL/api/projects/$PROJECT_ID/status" \
    #   -H "Content-Type: application/json" \
    #   -d "{\"status\": \"RUNNING\", \"publicUrl\": \"$PUBLIC_URL\"}" || true
    # Keep container running
    echo "🔄 Container is ready. Keeping it running..."
    tail -f /dev/null
else
    echo "❌ Failed to start static server"
    exit 1
fi
