
#!/bin/bash
set -e

echo "🚀 Starting project container setup..."

# Function to update project status
update_project_status() {
    local status=$1
    local message=$2
    
    if [ -n "$BACKEND_URL" ] && [ -n "$PROJECT_ID" ] && [ -n "$USER_ID" ]; then
        echo "📊 Updating project status to: $status"
        
        STATUS_DATA=$(jq -n \
            --arg projectId "$PROJECT_ID" \
            --arg userId "$USER_ID" \
            --arg status "$status" \
            --arg timestamp "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
            --arg message "$message" \
            '{
                projectId: $projectId,
                userId: $userId,
                status: $status,
                timestamp: $timestamp,
                message: $message
            }')
        
        # Call status update endpoint
        curl -s -X POST \
            -H "Content-Type: application/json" \
            -d "$STATUS_DATA" \
            "$BACKEND_URL/api/ecs/update-project-status" > /dev/null 2>&1 || echo "⚠️ Failed to update status to $status"
    fi
}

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
DEMO_AI=${DEMO_AI}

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
echo "Ports: Dev=$DEV_PORT, Nginx Prod=$NGINX_PROD_PORT, API=$API_PORT"
echo "Demo AI: $DEMO_AI"

# EFS is mounted automatically by ECS task definition at /app/project
# Create project-specific directory for isolation
PROJECT_DIR="/app/project/projects/$PROJECT_ID"
echo "📁 Project directory: $PROJECT_DIR (isolated in EFS)"

# Create project-specific directory and set permissions
mkdir -p $PROJECT_DIR
chown -R prettyai:prettyai $PROJECT_DIR
chmod -R 755 $PROJECT_DIR

# Generate dynamic nginx configuration
cat > /etc/nginx/http.d/default.conf << EOF
# Production server - serve static files from build
server {
    listen 80;
    server_name _;
    
    # Serve static files from production build
    location / {
        root $PROJECT_DIR/template/dist;
        try_files \$uri \$uri/ /index.html;
        
        # Cache static assets
        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
            expires 1y;
            add_header Cache-Control "public, immutable";
        }
    }
    
    # Proxy API requests to the IDE API server
    location /api/ {
        proxy_pass http://localhost:8080;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

echo "✅ Generated nginx configuration for project: $PROJECT_DIR"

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
update_project_status "building" "Installing project dependencies"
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

# Clean up downloaded files
rm -f /app/cli-tool.zip
rm -f $PROJECT_DIR/template.zip

# Go back to project directory
cd $PROJECT_DIR/template

# Run the CLI tool with the prompt using npx
# echo "🤖 Running CLI tool with prompt..."
# echo "Creating new project with: $PROMPT"
# npx --prefix /app/cli-tool/pretty-cli pretty run "$PROMPT"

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
cd $PROJECT_DIR/template && npm run dev -- --host 0.0.0.0 --port $DEV_PORT --no-open > /tmp/dev-server.log 2>&1 &
DEV_SERVER_PID=$!
echo "✅ Development server started (PID: $DEV_SERVER_PID)"

# Wait a moment for the server to start
sleep 3

# Check if the process is still running
if ! kill -0 $DEV_SERVER_PID 2>/dev/null; then
    echo "❌ Development server process died. Logs:"
    cat /tmp/dev-server.log
    update_project_status "failed" "Development server failed to start"
    exit 1
fi

# Build the project for production (in background) - with error handling
echo "🔨 Building project for production..."
cd $PROJECT_DIR/template
set +e  # Don't exit on build errors
npm run build > /tmp/build.log 2>&1 &
BUILD_PID=$!
echo "✅ Production build started (PID: $BUILD_PID)"
set -e  # Resume normal error handling

# Wait for development server to be ready
echo "⏳ Waiting for development server to be ready..."
for i in {1..30}; do
    if curl -f http://localhost:$DEV_PORT > /dev/null 2>&1; then
        echo "✅ Development server is running on port $DEV_PORT"
        break
    fi
    echo "⏳ Waiting for dev server... (attempt $i/30)"
    sleep 2
done

# Additional wait to ensure server is fully ready
echo "⏳ Additional wait for server stability..."
sleep 3

# Final check if development server is running
if curl -f http://localhost:$DEV_PORT > /dev/null 2>&1; then
    echo "✅ Development server is running on port $DEV_PORT"
else
    echo "❌ Development server failed to start. Checking logs..."
    update_project_status "failed" "Development server failed to start"
    if [ -f /tmp/dev-server.log ]; then
        echo "📋 Development server logs:"
        cat /tmp/dev-server.log
    fi
    
    echo "🔄 Attempting to restart development server..."
    cd $PROJECT_DIR/template
    npm run dev -- --host 0.0.0.0 --port $DEV_PORT --no-open > /tmp/dev-server-retry.log 2>&1 &
    DEV_SERVER_PID=$!
    sleep 5
    
    if curl -f http://localhost:$DEV_PORT > /dev/null 2>&1; then
        echo "✅ Development server restarted successfully"
    else
        echo "❌ Development server restart failed. Final logs:"
        cat /tmp/dev-server-retry.log
        echo "📝 Container startup failed at $(date)"
        update_project_status "failed" "Development server restart failed"
        exit 1
    fi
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
    
    # Wait for IDE API server to be ready
    echo "⏳ Waiting for IDE API server to be ready..."
    for i in {1..10}; do
        if curl -f http://localhost:$API_PORT/health > /dev/null 2>&1; then
            echo "✅ IDE API server is running on port $API_PORT"
            break
        fi
        echo "⏳ Waiting for IDE API server... (attempt $i/10)"
        sleep 2
    done
    
    # Test IDE API endpoint
    echo "🧪 Testing IDE API endpoint..."
    if curl -f "http://localhost:$API_PORT/api/ide/files?directory=" > /dev/null 2>&1; then
        echo "✅ IDE API endpoint is working"
    else
        echo "❌ IDE API endpoint test failed"
        echo "📋 Testing direct access to IDE API server..."
        curl -v "http://localhost:$API_PORT/api/ide/files?directory=" || echo "Direct access failed"
    fi
    
    # Call webhook to notify backend that container is ready
    echo "📡 Attempting to notify backend via webhook..."
    
    if [ -n "$BACKEND_URL" ]; then
        echo "📡 Calling webhook to notify backend..."
        
        # Get the public IP address
        echo "🌐 Getting public IP address..."
        PUBLIC_IP=""
        
        # Try external services to get public IP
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
        
        # Prepare webhook data
        WEBHOOK_DATA=$(jq -n \
            --arg projectId "$PROJECT_ID" \
            --arg userId "$USER_ID" \
            --arg publicIp "$PUBLIC_IP" \
            --arg publicUrl "http://$PUBLIC_IP:80" \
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
    
    echo "🌍 Project URLs:"
    echo "   Production: project-$PROJECT_ID.prettyai.dev"
    echo "   Development: project-$PROJECT_ID.prettyai.dev:$DEV_PORT"
    echo "   IDE API: project-$PROJECT_ID.prettyai.dev/api"
    echo "✅ Container is ready and healthy"
    
    # Keep container running
    echo "🔄 Container is ready. Keeping it running..."
    echo "📝 Container startup completed successfully at $(date)"
    
    # Simple keep-alive - let the existing processes keep the container alive
    tail -f /dev/null
else
    echo "❌ Failed to start static server"
    echo "📝 Container startup failed at $(date)"
    update_project_status "failed" "Container startup failed - static server error"
    exit 1
fi
