#!/bin/bash
set -e

echo "🔄 Starting existing project container setup..."

# Get environment variables
PROJECT_ID=${PROJECT_ID}
USER_ID=${USER_ID}
BACKEND_URL=${BACKEND_URL}
AWS_REGION=${AWS_REGION}
CLI_TOOL_S3_BUCKET=${CLI_TOOL_S3_BUCKET}
CLI_TOOL_S3_KEY=${CLI_TOOL_S3_KEY}
DOMAIN_NAME=${DOMAIN_NAME}
HOSTED_ZONE_ID=${HOSTED_ZONE_ID}
LETSENCRYPT_EMAIL=${LETSENCRYPT_EMAIL:-admin@prettyai.dev}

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
    exit 1
fi

if [ ! -d "$TEMPLATE_DIR" ]; then
    echo "❌ Template directory not found: $TEMPLATE_DIR"
    exit 1
fi

if [ ! -f "$TEMPLATE_DIR/package.json" ]; then
    echo "❌ package.json not found in: $TEMPLATE_DIR"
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

SUBDOMAIN=${DOMAIN_NAME:-project-$PROJECT_ID.prettyai.dev}
PREVIEW_SUBDOMAIN=preview-$SUBDOMAIN

# Generate dynamic nginx configuration pointing to existing project
cat > /etc/nginx/http.d/default.conf << EOF
# Production server - serve static files from existing build
server {
    listen 80;
    server_name $SUBDOMAIN;
    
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

echo "✅ Generated nginx configuration for existing project: $TEMPLATE_DIR"

# Install CLI tool into /app/cli-tool (if not already present)
echo "🔧 Ensuring CLI tool is installed..."
if [ -n "$CLI_TOOL_S3_BUCKET" ] && [ -n "$CLI_TOOL_S3_KEY" ]; then
    if [ ! -d "/app/cli-tool" ]; then
        echo "📥 Downloading CLI tool from S3..."
        cd /app
        aws s3 cp s3://$CLI_TOOL_S3_BUCKET/$CLI_TOOL_S3_KEY cli-tool.zip
        echo "📦 Extracting CLI tool..."
        unzip -q cli-tool.zip -d cli-tool
        cd /app/cli-tool
        echo "📦 Installing CLI tool dependencies..."
        npm install
        echo "🔨 Building CLI tool..."
        npm run build || true
        echo "🧹 Cleaning up CLI archive..."
        rm -f /app/cli-tool.zip
    else
        echo "✅ CLI tool already present at /app/cli-tool"
    fi
else
    echo "⚠️ CLI_TOOL_S3_BUCKET or CLI_TOOL_S3_KEY not set; skipping CLI install"
fi

# Go to project directory
cd $TEMPLATE_DIR

# Ensure project has a .gitignore (copy container-level template if present)
if [ -f /app/.gitignore ]; then
    if [ ! -f .gitignore ]; then
        cp /app/.gitignore .gitignore
    fi
fi

# Check if node_modules exists, if not install dependencies
if [ ! -d "node_modules" ]; then
    echo "📦 node_modules not found, installing dependencies..."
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
    WEBHOOK_DATA=$(jq -n --arg projectId "$PROJECT_ID" --arg userId "$USER_ID" --arg publicUrl "$PUBLIC_URL" --arg previewUrl "$PREVIEW_URL" --arg status "RUNNING" --arg timestamp "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '{projectId:$projectId,userId:$userId,publicUrl:$publicUrl,previewUrl:$previewUrl,status:$status,timestamp:$timestamp}')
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

echo "🌍 Existing Project URLs:"
echo "   Production: $SUBDOMAIN"
echo "   Development: $SUBDOMAIN:$DEV_PORT"
echo "   IDE API: $SUBDOMAIN/api"
echo "✅ Existing project container is ready and healthy"



# Keep container running
echo "🔄 Existing project container is ready. Keeping it running..."
echo "📝 Existing project container startup completed successfully at $(date)"

# Simple keep-alive - let the existing processes keep the container alive
tail -f /dev/null
