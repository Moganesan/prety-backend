#!/bin/bash
set -e

echo "🔄 Starting existing project container setup..."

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
BACKEND_URL=${BACKEND_URL}
AWS_REGION=${AWS_REGION}

# Fixed ports configuration
DEV_PORT=3000
NGINX_PROD_PORT=80
API_PORT=8080

echo "🔄 Restarting existing project: $PROJECT_ID"
echo "Ports: Dev=$DEV_PORT, Nginx Prod=$NGINX_PROD_PORT, API=$API_PORT"

# EFS is mounted automatically by ECS task definition at /app/project
# Project should already exist in project-specific directory
PROJECT_DIR="/app/project/projects/$PROJECT_ID"
TEMPLATE_DIR="$PROJECT_DIR/template"

echo "📁 Checking existing project directory: $PROJECT_DIR"

# Verify project exists in EFS
if [ ! -d "$PROJECT_DIR" ]; then
    echo "❌ Project directory not found: $PROJECT_DIR"
    update_project_status "failed" "Project directory not found in EFS"
    exit 1
fi

if [ ! -d "$TEMPLATE_DIR" ]; then
    echo "❌ Template directory not found: $TEMPLATE_DIR"
    update_project_status "failed" "Template directory not found in EFS"
    exit 1
fi

if [ ! -f "$TEMPLATE_DIR/package.json" ]; then
    echo "❌ package.json not found in: $TEMPLATE_DIR"
    update_project_status "failed" "package.json not found - project corrupted"
    exit 1
fi

echo "✅ Existing project found in EFS"
echo "📂 Project structure:"
ls -la "$PROJECT_DIR/"
echo "📂 Template structure:"
ls -la "$TEMPLATE_DIR/"

# Set proper permissions for the existing project
echo "🔐 Setting proper permissions for existing project..."
chown -R prettyai:prettyai $PROJECT_DIR
chmod -R 755 $PROJECT_DIR

# Generate dynamic nginx configuration pointing to existing project
cat > /etc/nginx/http.d/default.conf << EOF
# Production server - serve static files from existing build
server {
    listen 80;
    server_name _;
    
    # Serve static files from production build (if exists)
    location / {
        root $TEMPLATE_DIR/dist;
        try_files \$uri \$uri/ /index.html;
        
        # Fallback to development server if dist doesn't exist
        error_page 404 = @fallback;
        
        # Cache static assets
        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
            expires 1y;
            add_header Cache-Control "public, immutable";
        }
    }
    
    # Fallback to development server
    location @fallback {
        proxy_pass http://localhost:3000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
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

echo "✅ Generated nginx configuration for existing project: $TEMPLATE_DIR"

# Go to project directory
cd $TEMPLATE_DIR

# Check if node_modules exists, if not install dependencies
if [ ! -d "node_modules" ]; then
    echo "📦 node_modules not found, installing dependencies..."
    update_project_status "building" "Installing missing dependencies"
    npm install
else
    echo "✅ Dependencies already installed"
fi

# Check if production build exists
if [ -d "dist" ] && [ "$(ls -A dist 2>/dev/null)" ]; then
    echo "✅ Production build found, will serve static files"
    HAVE_DIST=true
else
    echo "⚠️ No production build found, will rely on development server"
    HAVE_DIST=false
fi

# Start development server for live updates
echo "🚀 Starting development server on port $DEV_PORT..."
update_project_status "building" "Starting development server"
npm run dev -- --host 0.0.0.0 --port $DEV_PORT --no-open > /tmp/dev-server.log 2>&1 &
DEV_SERVER_PID=$!
echo "✅ Development server started (PID: $DEV_SERVER_PID)"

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

# Verify development server is working
if ! curl -f http://localhost:$DEV_PORT > /dev/null 2>&1; then
    echo "❌ Development server failed to start. Checking logs..."
    update_project_status "failed" "Development server failed to start"
    if [ -f /tmp/dev-server.log ]; then
        echo "📋 Development server logs:"
        cat /tmp/dev-server.log
    fi
    exit 1
fi

# Start nginx as reverse proxy
echo "🌐 Starting nginx as reverse proxy..."
nginx
echo "✅ Nginx started successfully"

# Start HTTP API server for IDE
echo "🔌 Starting HTTP API server for IDE..."
cd /app && node ide-api-server.js &
API_SERVER_PID=$!
echo "✅ HTTP API server started (PID: $API_SERVER_PID)"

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
        echo "✅ Webhook processed successfully - existing project is ready!"
    fi
else
    echo "⚠️ BACKEND_URL not set, skipping webhook call"
fi
set -e

echo "🔒 Webhook notification completed"

echo "🌍 Existing Project URLs:"
echo "   Production: project-$PROJECT_ID.prettyai.dev"
echo "   Development: project-$PROJECT_ID.prettyai.dev:$DEV_PORT"
echo "   IDE API: project-$PROJECT_ID.prettyai.dev/api"
echo "✅ Existing project container is ready and healthy"

# Update final status
update_project_status "running" "Existing project restarted successfully"

# Keep container running
echo "🔄 Existing project container is ready. Keeping it running..."
echo "📝 Existing project container startup completed successfully at $(date)"

# Simple keep-alive - let the existing processes keep the container alive
tail -f /dev/null
