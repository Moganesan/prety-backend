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
    nfs-utils

# Set working directory
WORKDIR /app

# Create non-root user for Pretty AI container
RUN addgroup -g 1001 -S prettyai
RUN adduser -S prettyai -u 1001

# Create directories for project and templates
# Note: /app/project will be mounted from EFS at runtime
RUN mkdir -p /app/project /app/templates /app/.npm-cache /app/efs-mount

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

# Copy startup script and API server
COPY startup.sh /app/
COPY ide-api-server.js /app/

# Install Express.js for the API server
RUN npm install express

# Set permissions for startup script (do this as root)
RUN chmod +x /app/startup.sh

# Change ownership of the app directory to prettyai user
RUN chown -R prettyai:prettyai /app

# Ensure nginx directories have proper permissions for root user
RUN chown -R root:root /etc/nginx /var/log/nginx

# Keep root user for EFS and nginx operations
# USER prettyai

# Expose ports
EXPOSE 3000 80 443 8080

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000/ || exit 1

# Start the application
CMD ["/app/startup.sh"] 