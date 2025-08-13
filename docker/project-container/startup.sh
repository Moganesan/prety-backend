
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
BACKEND_URL=${BACKEND_URL}
AWS_REGION=${AWS_REGION}

# Fixed ports configuration
DEV_PORT=3000
NGINX_PROD_PORT=80
API_PORT=8080

# 1. Create a new GitHub repo using the API
GITHUB_TOKEN=${GITHUB_TOKEN}
REPO_NAME="project-$PROJECT_ID"
ORG=${ORG:-"pretty-developer"}
API_URL="https://api.github.com/orgs/$ORG/repos"

echo "Project ID: $PROJECT_ID"
echo "Template S3: s3://$TEMPLATE_S3_BUCKET/$TEMPLATE_S3_KEY"
echo "CLI Tool S3: s3://$CLI_TOOL_S3_BUCKET/$CLI_TOOL_S3_KEY"
echo "Prompt: $PROMPT"
echo "Ports: Dev=$DEV_PORT, Nginx Dev=$NGINX_DEV_PORT, Nginx Prod=$NGINX_PROD_PORT, API=$API_PORT"

# Create project directory (container is dedicated to this project)
PROJECT_DIR="/app/project"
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
# echo "🤖 Running CLI tool with prompt..."
# echo "Creating new project with: $PROMPT"
# npx --prefix /app/cli-tool/pretty-cli pretty run "$PROMPT"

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
    npx --prefix /app/cli-tool/pretty-cli pretty run "fix this errors $ERROR_LINES"
else
    echo "✅ No errors found in logs. Skipping auto-fix."
fi

# Create repo
echo "🌐 Creating GitHub repository..."
REPO_RESPONSE=$(curl -s -H "Authorization: token $GITHUB_TOKEN" -d "{\"name\":\"$REPO_NAME\"}" $API_URL)

# Debug: Print the response to see what we're working with
echo "GitHub API Response: $REPO_RESPONSE"

# Extract clone_url using awk (more reliable)
CLONE_URL=$(echo "$REPO_RESPONSE" | awk -F'"' '/"clone_url"/{print $4}')

if [ -z "$CLONE_URL" ]; then
    echo "❌ Failed to extract clone_url from response. Response: $REPO_RESPONSE"
    exit 1
fi

echo "✅ Created GitHub repository: $REPO_NAME"
echo "✅ Clone URL: $CLONE_URL"

# 2. Initialize Git in the project directory
git init
git config user.name "Pretty AI Bot"
git config user.email "bot@prety.dev"

# 3. Add remote origin with token authentication
# Convert HTTPS URL to include token for authentication
AUTH_URL=$(echo $CLONE_URL | sed "s|https://|https://$GITHUB_TOKEN@|")
git remote add origin $AUTH_URL

# 4. Commit and push
git add .
git commit -m "Initial commit from Pretty AI platform"
git branch -M main
git push -u origin main

# Start development server for instant updates
echo "🚀 Starting development server on port $DEV_PORT..."
cd $PROJECT_DIR/template && npm run dev -- --host 0.0.0.0 --port $DEV_PORT --no-open &
DEV_SERVER_PID=$!
echo "✅ Development server started (PID: $DEV_SERVER_PID)"

# Build the project for production
echo "🔨 Building project for production..."
cd $PROJECT_DIR/template && npm run build
echo "✅ Production build completed - nginx will serve static files from dist folder"

# Check if development server is running
if curl -f http://localhost:$DEV_PORT > /dev/null 2>&1; then
    echo "✅ Development server is running on port $DEV_PORT"
    
    # Get the public IP address using multiple methods
    echo "🌐 Getting public IP address..."
    PUBLIC_IP=""
    
    # Method 2: Try external services
    if [ -z "$PUBLIC_IP" ]; then
        echo "🔍 Trying external IP services..."
        PUBLIC_IP=$(curl -s --connect-timeout 5 https://ipinfo.io/ip 2>/dev/null || echo "")
        if [ -n "$PUBLIC_IP" ]; then
            echo "✅ Got public IP from ipinfo.io: $PUBLIC_IP"
        fi
    fi
    
    if [ -z "$PUBLIC_IP" ]; then
        echo "⚠️ Could not determine public IP address"
    else
        echo "🌐 Public IP address: $PUBLIC_IP"
    fi

    # Start nginx as reverse proxy
    echo "🌐 Starting nginx as reverse proxy..."
    nginx
    
    echo "✅ Nginx started successfully"
    echo "🌐 Application accessible via HTTP on port 80"
    
    # Start HTTP API server for IDE
    echo "🔌 Starting HTTP API server for IDE..."
    cd /app && node ide-api-server.js &
    API_SERVER_PID=$!
    
    echo "✅ HTTP API server started (PID: $API_SERVER_PID)"
    echo "🔌 IDE API accessible on port $API_PORT"
    
    # Call webhook to notify backend that container is ready
    echo "📡 Attempting to notify backend via webhook..."
    
    if [ -n "$BACKEND_URL" ]; then
        echo "📡 Calling webhook to notify backend..."
        
        # Prepare webhook data
        WEBHOOK_DATA=$(jq -n \
            --arg projectId "$PROJECT_ID" \
            --arg userId "$USER_ID" \
            --arg publicIp "$PUBLIC_IP" \
            --arg publicUrl "$WEBHOOK_URL" \
            --arg status "RUNNING" \
            --arg timestamp "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
            '{
                projectId: $projectId,
                userId: $userId,
                publicIp: (if $publicIp != "" then $publicIp else null end),
                publicUrl: (if $publicIp != "" then $publicUrl else null end),
                status: $status,
                timestamp: $timestamp
            }')
        
        # Call webhook with retry logic
        WEBHOOK_SUCCESS=false
        set +e
        for attempt in 1 2 3; do
            echo "📡 Webhook attempt $attempt/3..."
            
            # Use timeout to prevent hanging
            WEBHOOK_RESPONSE=$(timeout 30 curl -s -w "\n%{http_code}" \
                -X POST \
                -H "Content-Type: application/json" \
                -d "$WEBHOOK_DATA" \
                "$BACKEND_URL/api/ecs/container-ready" 2>/dev/null)
            
            CURL_EXIT_CODE=$?
            
            if [ $CURL_EXIT_CODE -eq 124 ]; then
                echo "❌ Webhook call timed out after 30 seconds"
                if [ $attempt -lt 3 ]; then
                    echo "⏳ Retrying in 10 seconds..."
                    sleep 10
                fi
                continue
            fi
            
            HTTP_CODE=$(echo "$WEBHOOK_RESPONSE" | tail -n1)
            RESPONSE_BODY=$(echo "$WEBHOOK_RESPONSE" | head -n -1)
            
            if [ "$HTTP_CODE" = "200" ]; then
                echo "✅ Webhook call successful!"
                echo "📊 Response: $RESPONSE_BODY"
                
                # Check if webhook was successful
                if echo "$RESPONSE_BODY" | jq -e '.success == true' >/dev/null 2>&1; then
                    echo "✅ Webhook processed successfully!"
                    WEBHOOK_SUCCESS=true
                    break
                else
                    echo "⚠️ Webhook succeeded but processing failed"
                    if [ $attempt -lt 3 ]; then
                        echo "⏳ Retrying in 10 seconds..."
                        sleep 10
                    else
                        echo "❌ Webhook processing failed after 3 attempts"
                        WEBHOOK_SUCCESS=true  # Webhook succeeded, but processing failed
                    fi
                fi
            else
                echo "❌ Webhook call failed (HTTP $HTTP_CODE): $RESPONSE_BODY"
                if [ $attempt -lt 3 ]; then
                    echo "⏳ Retrying in 5 seconds..."
                    sleep 5
                fi
            fi
        done
        
        if [ "$WEBHOOK_SUCCESS" = false ]; then
            echo "⚠️ Webhook call failed after 3 attempts, but continuing..."
        else
            echo "✅ Webhook processed successfully - project is ready!"
        fi
    else
        echo "⚠️ BACKEND_URL not set, skipping webhook call"
    fi
    set -e
    echo "🔒 Webhook notification completed"
    
    # With the new optimized approach, the public URL is managed by the backend
    # and accessed via ALB + subdomain (project-{id}.prettyai.dev)
    echo "🌍 Project URLs:"
    echo "   Production: project-$PROJECT_ID.prettyai.dev"
    echo "   Development: project-$PROJECT_ID.prettyai.dev:$DEV_PORT"
    echo "   IDE API: project-$PROJECT_ID.prettyai.dev:$API_PORT"
    echo "🔒 Container running in private subnet (no direct public access)"
    echo "🌐 Traffic routed through Application Load Balancer"
    
    # Log container readiness for ECS service health checks
    echo "✅ Container is ready and healthy"
    echo "📊 ECS Service will handle health checks and routing"
    
    # Keep container running
    echo "🔄 Container is ready. Keeping it running..."
    echo "📝 Container startup completed successfully at $(date)"
    
    # Simple keep-alive - let the existing processes keep the container alive
    tail -f /dev/null
else
    echo "❌ Failed to start static server"
    echo "📝 Container startup failed at $(date)"
    exit 1
fi
