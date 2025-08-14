# IDE API Endpoints (REST API)

## Overview

The IDE functionality is implemented using **REST API endpoints** for cost efficiency and scalability. Each container is dedicated to a single project, so the API endpoints are simplified without project ID parameters.

## Cost Benefits

### 🚀 **REST API Approach (Current)**

- **Shared Infrastructure**: Single API server handles all projects
- **Resource Usage**: Only consumes resources when requests are made
- **Monthly Cost**: ~$5-10 for entire service
- **Scalability**: Stateless requests, easy to scale horizontally

### 💰 **Cost Comparison**

- **WebSocket Approach**: ~$30-50 per active project container
- **REST API Approach**: ~$5-10 for entire service
- **Savings**: 80-90% cost reduction

## API Endpoints

### Container Status

```
GET /api/ide/status/:projectId
```

Get the current status of a project container.

### File Operations

#### List Files

```
GET /api/ide/files?directory=path/to/dir
```

List files and directories in the specified path.

#### Read File

```
GET /api/ide/files/read?filePath=path/to/file
```

Read the content of a specific file.

#### Write File

```
POST /api/ide/files/write
Content-Type: application/json

{
  "filePath": "path/to/file",
  "content": "file content"
}
```

Write content to a file.

#### Create File/Directory

```
POST /api/ide/files/create
Content-Type: application/json

{
  "filePath": "path/to/file",
  "isDirectory": false
}
```

Create a new file or directory.

#### Delete File

```
DELETE /api/ide/files/delete?filePath=path/to/file
```

Delete a file.

### Command Execution

#### Run Command

```
POST /api/ide/command/run
Content-Type: application/json

{
  "command": "npm install",
  "cwd": "optional/working/directory"
}
```

Execute a command in the project container.

### Project Operations

#### Build Project

```
POST /api/ide/project/build
```

Build the project using `npm run build`.

#### Start Dev Server

```
POST /api/ide/project/dev-server/start
```

Start the development server with hot reload enabled.

#### Stop Dev Server

```
POST /api/ide/project/dev-server/stop
```

Stop the development server.

#### Get Project Info

```
GET /api/ide/project/info
```

Get project information and status.

#### Get Dev Server Status

```
GET /dev-server/status
```

Check if the development server is running and accessible.

#### Get Project URLs

```
GET /api/ide/project/:projectId/urls
```

Get the URLs for production, development, and API access.

## Response Format

All endpoints return responses in the following format:

```json
{
  "success": true,
  "data": { ... },
  "error": null
}
```

Or for errors:

```json
{
  "success": false,
  "data": null,
  "error": "Error message"
}
```

## Usage Examples

### JavaScript/TypeScript

```javascript
// List files in project
const response = await fetch('/api/ide/files?directory=src');
const files = await response.json();

// Read a file
const fileResponse = await fetch('/api/ide/files/read?filePath=src/App.js');
const fileContent = await fileResponse.json();

// Write to a file
await fetch('/api/ide/files/write', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    filePath: 'src/App.js',
    content: 'console.log("Hello World");',
  }),
});

// Run a command
await fetch('/api/ide/command/run', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    command: 'npm install react',
  }),
});

// Check dev server status
const statusResponse = await fetch('/dev-server/status');
const status = await statusResponse.json();
```

### cURL

```bash
# List files
curl "http://project-domain.com/api/ide/files?directory=src"

# Read file
curl "http://project-domain.com/api/ide/files/read?filePath=src/App.js"

# Write file
curl -X POST "http://project-domain.com/api/ide/files/write" \
  -H "Content-Type: application/json" \
  -d '{"filePath": "src/App.js", "content": "console.log(\"Hello\");"}'

# Run command
curl -X POST "http://project-domain.com/api/ide/command/run" \
  -H "Content-Type: application/json" \
  -d '{"command": "npm install"}'

# Check dev server status
curl "http://project-domain.com/dev-server/status"

# Build project
curl -X POST "http://project-domain.com/api/ide/project/build"
```

## Container Architecture

### Port Configuration

- **Port 80**: Production build (Nginx serves static files) + API reverse proxy
- **Port 3000**: Development server (Vite with hot reload)
- **Port 8080**: IDE API server (Express.js) - internal only

### Nginx Reverse Proxy

Nginx automatically proxies all `/api/*` requests to the IDE API server:

```nginx
location /api/ {
    proxy_pass http://localhost:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### Directory Structure

```
/app/project/projects/PROJECT_ID/
├── template/          # Project source code
│   ├── src/
│   ├── package.json
│   └── dist/         # Production build
└── templates/        # Template storage
```

## Hot Reload Features

### Development Mode

- **Hot Reload**: Automatic browser refresh on file changes
- **File Watching**: Vite monitors file system changes
- **Instant Updates**: Changes appear immediately in browser
- **Direct Access**: Development server accessible at `http://project-domain.com:3000`

### Production Mode

- **Static Files**: Nginx serves optimized build from `/app/project/projects/PROJECT_ID/template/dist`
- **Caching**: Static assets cached for performance
- **API Proxy**: Nginx proxies `/api/*` requests to IDE API server

## Benefits

1. **Cost Efficient**: No persistent connections, only pay for actual usage
2. **Scalable**: Easy to add more API servers behind a load balancer
3. **Simple**: Standard HTTP requests, no WebSocket complexity
4. **Reliable**: HTTP retry mechanisms, better error handling
5. **Compatible**: Works with any HTTP client, no special libraries needed
6. **Simplified URLs**: No project ID in paths, cleaner API design
7. **Dedicated Containers**: Each container serves one project exclusively

## Error Handling

### Common Error Responses

```json
{
  "success": false,
  "error": "File not found"
}
```

```json
{
  "success": false,
  "error": "Development server not running"
}
```

```json
{
  "success": false,
  "error": "Container not accessible"
}
```

## Future Considerations

If real-time features are needed in the future, we can implement:

- **Server-Sent Events (SSE)** for one-way real-time updates
- **Polling** for status updates
- **WebSocket on-demand** for specific real-time features only
