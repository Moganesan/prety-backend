#!/bin/bash

echo "🔒 HTTPS Setup Script"
echo "===================="

# Configuration
DOMAIN="project-cme8fz1u60001itf4pj2r0994.prettyai.dev"
CONTAINER_IP="15.207.54.251"
CONTAINER_PORT="3000"

echo ""
echo "📊 Configuration:"
echo "  Domain: $DOMAIN"
echo "  Container IP: $CONTAINER_IP"
echo "  Container Port: $CONTAINER_PORT"

echo ""
echo "🔧 Setting up HTTPS with nginx reverse proxy..."

# Install nginx and certbot
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx

# Create nginx configuration
sudo tee /etc/nginx/sites-available/$DOMAIN > /dev/null <<EOF
server {
    listen 80;
    server_name $DOMAIN;
    
    location / {
        proxy_pass http://$CONTAINER_IP:$CONTAINER_PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

# Enable the site
sudo ln -sf /etc/nginx/sites-available/$DOMAIN /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Get SSL certificate
echo ""
echo "🔐 Getting SSL certificate from Let's Encrypt..."
sudo certbot --nginx -d $DOMAIN --non-interactive --agree-tos --email your-email@example.com

echo ""
echo "✅ HTTPS setup complete!"
echo "🌐 Your site should now be accessible at: https://$DOMAIN"
echo ""
echo "📋 Next Steps:"
echo "1. Update your DNS record to point to this server's IP"
echo "2. Test HTTPS access: https://$DOMAIN"
echo "3. Certificate will auto-renew every 60 days"
