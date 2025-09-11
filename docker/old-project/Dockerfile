FROM node:20-alpine

# Install necessary packages
RUN apk add --no-cache \
    git \
    curl \
    bash \
    python3 \
    make \
    g++ \
    aws-cli \
    unzip \
    procps \
    jq \
    nginx \
    net-tools \
    iproute2 \
    nfs-utils \
    bind-tools \
    certbot \
    certbot-nginx

# Set working directory
WORKDIR /app

# Create non-root user for Pretty AI container
RUN addgroup -g 1001 -S prettyai
RUN adduser -S prettyai -u 1001

RUN mkdir -p /app/.npm-cache

# Set memory optimization environment variables
ENV NODE_OPTIONS="--max-old-space-size=2048"
ENV NPM_CONFIG_CACHE="/app/.npm-cache"
ENV NPM_CONFIG_TMP="/tmp"
ENV BROWSER=none

# Create nginx configuration directories
RUN mkdir -p /etc/nginx/http.d /var/log/nginx

# Copy nginx configuration files
COPY nginx.conf /etc/nginx/nginx.conf
COPY nginx-default.conf /etc/nginx/http.d/default.conf

# Copy startup script for existing projects and API server
COPY startup-existing.sh /app/
COPY ide-api-server.js /app/
COPY .gitignore /app/.gitignore

# Install Express.js for the API server
RUN npm install express pm2 -g && npm install express

# Set permissions for startup script (do this as root)
RUN chmod +x /app/startup-existing.sh

# Change ownership of the app directory to prettyai user
RUN chown -R prettyai:prettyai /app

# Ensure nginx directories have proper permissions for root user
RUN chown -R root:root /etc/nginx /var/log/nginx

# Keep root user for EFS and nginx operations
# USER prettyai

# Expose ports
EXPOSE 3000 80 443 8080

# Health check - check if development server is responding
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000/ || exit 1

# Start the application using the existing project startup script
CMD ["/app/startup-existing.sh"]