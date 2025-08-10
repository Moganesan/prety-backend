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
MODIFICATION_PROMPT=${MODIFICATION_PROMPT}
PORT=${PORT:-3000}
BACKEND_URL=${BACKEND_URL}
AWS_REGION=${AWS_REGION}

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
if [ -n "$MODIFICATION_PROMPT" ]; then
    echo "Modifying existing project with: $MODIFICATION_PROMPT"
    # npx will look for pretty in node_modules/.bin of the CLI tool
    npx --prefix /app/cli-tool/pretty-cli pretty modify "$MODIFICATION_PROMPT"
else
    echo "Creating new project with: $PROMPT"
    npx --prefix /app/cli-tool/pretty-cli pretty run "$PROMPT"
fi

# Build the project and capture logs
echo "🔨 Building project..."
LOG_FILE="$PROJECT_DIR/startup.log"
exec > >(tee -a "$LOG_FILE") 2>&1
npm run build
BUILD_EXIT_CODE=$?

# If errors are found in the log, extract and send only error lines to the CLI tool
if grep -iq "error" "$LOG_FILE"; then
    echo "❌ Error found in logs, sending error lines to pretty CLI for auto-fix..."
    ERROR_LINES=$(grep -i "error" "$LOG_FILE" | tail -c 10000)
    npx --prefix /app/cli-tool/pretty-cli pretty fix "$ERROR_LINES"
else
    echo "✅ No errors found in logs. Skipping auto-fix."
fi

# Start the development server
echo "🌐 Starting development server..."
npm run dev -- --host 0.0.0.0 --port $PORT &

# Wait for the server to start
echo "⏳ Waiting for server to start..."
sleep 15

# Check if server is running
if curl -f http://localhost:$PORT > /dev/null 2>&1; then
    echo "✅ Server is running on port $PORT"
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
    echo "❌ Failed to start server"
    exit 1
fi