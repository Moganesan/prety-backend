#!/bin/bash

echo "🚀 Starting ngrok tunnel for local backend..."

# Kill any existing ngrok processes
pkill ngrok 2>/dev/null || true

# Start ngrok tunnel on port 5050 (adjust if your backend runs on different port)
ngrok http 5050 --log=stdout > ngrok.log 2>&1 &

# Wait for ngrok to start
sleep 3

# Get the public URL
NGROK_URL=$(curl -s http://localhost:4040/api/tunnels | jq -r '.tunnels[0].public_url')

if [ -n "$NGROK_URL" ] && [ "$NGROK_URL" != "null" ]; then
    echo "✅ Ngrok tunnel started successfully!"
    echo "🌐 Public URL: $NGROK_URL"
    echo ""
    echo "📋 Ngrok dashboard: http://localhost:4040"
else
    echo "❌ Failed to start ngrok tunnel"
    exit 1
fi
