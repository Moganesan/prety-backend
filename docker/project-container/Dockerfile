# Use Node.js 18 Alpine for smaller image size
FROM node:18-alpine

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
    procps

# Set working directory
WORKDIR /app

# Create non-root user for Pretty AI container
RUN addgroup -g 1001 -S prettyai
RUN adduser -S prettyai -u 1001

# Create directories for projects and templates
RUN mkdir -p /app/projects /app/templates /app/.npm-cache

# Set memory optimization environment variables
ENV NODE_OPTIONS="--max-old-space-size=2048"
ENV NPM_CONFIG_CACHE="/app/.npm-cache"
ENV NPM_CONFIG_TMP="/tmp"

# Copy startup script first
COPY startup.sh /app/

# Set permissions for startup script (do this as root)
RUN chmod +x /app/startup.sh

# Change ownership of the app directory to prettyai user
RUN chown -R prettyai:prettyai /app

# Switch to non-root user
USER prettyai

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000/ || exit 1

# Start the application
CMD ["/app/startup.sh"] 