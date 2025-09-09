
#!/bin/bash
set -e

echo "🚀 Starting project container setup..."

# Function to update project status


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
DOMAIN_NAME=${DOMAIN_NAME}
HOSTED_ZONE_ID=${HOSTED_ZONE_ID}
LETSENCRYPT_EMAIL=${LETSENCRYPT_EMAIL:-admin@prettyai.dev}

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
SUBDOMAIN=${DOMAIN_NAME:-project-$PROJECT_ID.prettyai.dev}
PREVIEW_SUBDOMAIN=preview-$SUBDOMAIN

cat > /etc/nginx/http.d/default.conf << EOF
# Production server - serve static files from build
server {
    listen 80;
    server_name $SUBDOMAIN;
    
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

# Preview subdomain - proxy everything to Vite dev server
server {
    listen 80;
    server_name $PREVIEW_SUBDOMAIN;

    location / {
        proxy_pass http://localhost:3000/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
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
cd cli-tool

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
echo "🤖 Running CLI tool with prompt..."
echo "Creating new project with: $PROMPT"
npx --prefix /app/cli-tool pretty run "$PROMPT"

# Ensure project has a .gitignore (copy container-level template if present)
if [ -f /app/.gitignore ]; then
    if [ ! -f .gitignore ]; then
        cp /app/.gitignore .gitignore
    fi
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
cd $PROJECT_DIR/template && npm run dev -- --host 0.0.0.0 --port $DEV_PORT --no-open > /tmp/dev-server.log 2>&1 &
DEV_SERVER_PID=$!
echo "✅ Development server started (PID: $DEV_SERVER_PID)"

# Wait a moment for the server to start
sleep 3

# Check if the process is still running
if ! kill -0 $DEV_SERVER_PID 2>/dev/null; then
    echo "❌ Development server process died. Logs:"
    cat /tmp/dev-server.log
    echo "❌ Development server failed to start"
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
        echo "❌ Development server restart failed"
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
    
    # Public endpoint setup (DNS + SSL) and webhook
    echo "📡 Setting up public endpoint (DNS + SSL) and notifying backend..."
    if [ -n "$BACKEND_URL" ]; then
        echo "🌐 Determining public IP address..."
        PUBLIC_IP=$(curl -s --connect-timeout 5 https://ipinfo.io/ip 2>/dev/null || echo "")
        if [ -z "$PUBLIC_IP" ]; then
            echo "⚠️ Could not determine public IP address; DNS/SSL setup will be skipped"
        else
            echo "✅ Public IP: $PUBLIC_IP"
            if [ -n "$HOSTED_ZONE_ID" ]; then
                echo "📝 Creating/Updating Route53 records: $SUBDOMAIN and $PREVIEW_SUBDOMAIN -> $PUBLIC_IP"
                aws route53 change-resource-record-sets --hosted-zone-id "$HOSTED_ZONE_ID" --change-batch "{\"Changes\":[{\"Action\":\"UPSERT\",\"ResourceRecordSet\":{\"Name\":\"$SUBDOMAIN\",\"Type\":\"A\",\"TTL\":60,\"ResourceRecords\":[{\"Value\":\"$PUBLIC_IP\"}]}},{\"Action\":\"UPSERT\",\"ResourceRecordSet\":{\"Name\":\"$PREVIEW_SUBDOMAIN\",\"Type\":\"A\",\"TTL\":60,\"ResourceRecords\":[{\"Value\":\"$PUBLIC_IP\"}]}}]}" || echo "⚠️ Route53 change failed"
                echo "⏳ Waiting for DNS to propagate..."
                for i in {1..30}; do
                    RESOLVED_IP=$(nslookup $SUBDOMAIN 2>/dev/null | awk '/^Address: /{print $2; exit}')
                    if [ "$RESOLVED_IP" = "$PUBLIC_IP" ]; then
                        echo "✅ DNS propagated: $SUBDOMAIN -> $RESOLVED_IP"
                        break
                    fi
                    echo "⏳ DNS not ready yet (attempt $i/30)..."
                    sleep 5
                done
                echo "🔐 Requesting SSL certificates via Let's Encrypt..."
                certbot --nginx -d "$SUBDOMAIN" -d "$PREVIEW_SUBDOMAIN" --non-interactive --agree-tos -m "$LETSENCRYPT_EMAIL" --redirect || echo "⚠️ Certbot failed"
                nginx -s reload || true
            else
                echo "⚠️ HOSTED_ZONE_ID not set; skipping Route53 and SSL setup"
            fi
        fi

        PUBLIC_URL="https://$SUBDOMAIN"
        PREVIEW_URL="https://$PREVIEW_SUBDOMAIN"
        echo "📬 Notifying backend with domains: $PUBLIC_URL (prod), $PREVIEW_URL (preview)"
        WEBHOOK_DATA=$(jq -n \
            --arg projectId "$PROJECT_ID" \
            --arg userId "$USER_ID" \
            --arg publicUrl "$PUBLIC_URL" \
            --arg previewUrl "$PREVIEW_URL" \
            --arg status "RUNNING" \
            --arg timestamp "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
            '{projectId: $projectId, userId: $userId, publicUrl: $publicUrl, previewUrl: $previewUrl, status: $status, timestamp: $timestamp}')

        WEBHOOK_SUCCESS=false
        set +e
        for attempt in 1 2 3; do
            echo "📡 Webhook attempt $attempt/3..."
            WEBHOOK_RESPONSE=$(timeout 30 curl -s -w "\n%{http_code}" -X POST -H "Content-Type: application/json" -d "$WEBHOOK_DATA" "$BACKEND_URL/api/ecs/container-ready" 2>/dev/null)
            HTTP_CODE=$(echo "$WEBHOOK_RESPONSE" | tail -n1)
            RESPONSE_BODY=$(echo "$WEBHOOK_RESPONSE" | head -n -1)
            if [ "$HTTP_CODE" = "200" ]; then
                echo "✅ Webhook call successful!"
                WEBHOOK_SUCCESS=true
                break
            else
                echo "❌ Webhook call failed (HTTP $HTTP_CODE): $RESPONSE_BODY"
                [ $attempt -lt 3 ] && echo "⏳ Retrying in 5 seconds..." && sleep 5
            fi
        done
        set -e
        echo "🔒 Webhook notification completed"
    else
        echo "⚠️ BACKEND_URL not set, skipping webhook call"
    fi

    echo "🌍 Project URLs:"
    echo "   Production: $SUBDOMAIN"
    echo "   Development: $SUBDOMAIN:$DEV_PORT"
    echo "   IDE API: $SUBDOMAIN/api"
    echo "✅ Container is ready and healthy"
    
    echo "📸 Taking initial screenshot..."
    if [ -n "$BACKEND_URL" ]; then
        SCREENSHOT_DATA=$(jq -n --arg projectId "$PROJECT_ID" --arg userId "$USER_ID" --arg url "https://$SUBDOMAIN" '{projectId:$projectId,userId:$userId,url:$url}')
        curl -s -X POST -H "Content-Type: application/json" -d "$SCREENSHOT_DATA" "$BACKEND_URL/api/ecs/take-screenshot" > /dev/null 2>&1 || echo "⚠️ Failed to take screenshot"
    fi
    
    # Keep container running
    echo "🔄 Container is ready. Keeping it running..."
    echo "📝 Container startup completed successfully at $(date)"
    
    # Simple keep-alive - let the existing processes keep the container alive
    tail -f /dev/null
else
    echo "❌ Failed to start static server"
    echo "📝 Container startup failed at $(date)"
    echo "❌ Container startup failed - static server error"
    exit 1
fi
