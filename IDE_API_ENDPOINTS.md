# IDE API Endpoints (REST API)

## Overview

The IDE functionality is now implemented using **REST API endpoints** instead of WebSocket connections for better cost efficiency and scalability.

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
GET /api/ide/files/:projectId?directory=path/to/dir
```

List files and directories in the specified path.

#### Read File

```
GET /api/ide/files/:projectId/read?filePath=path/to/file
```

Read the content of a specific file.

#### Write File

```
POST /api/ide/files/:projectId/write
Content-Type: application/json

{
  "filePath": "path/to/file",
  "content": "file content"
}
```

Write content to a file.

#### Create File/Directory

```
POST /api/ide/files/:projectId/create
Content-Type: application/json

{
  "filePath": "path/to/file",
  "isDirectory": false
}
```

Create a new file or directory.

#### Delete File

```
DELETE /api/ide/files/:projectId/delete?filePath=path/to/file
```

Delete a file.

### Command Execution

#### Run Command

```
POST /api/ide/command/:projectId/run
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
POST /api/ide/project/:projectId/build
```

Build the project using `npm run build`.

#### Start Dev Server

```
POST /api/ide/project/:projectId/dev-server/start
```

Start the development server.

#### Stop Dev Server

```
POST /api/ide/project/:projectId/dev-server/stop
```

Stop the development server.

#### Get Project Info

```
GET /api/ide/project/:projectId/info
```

Get project information and status.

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
const response = await fetch('/api/ide/files/project-123?directory=src');
const files = await response.json();

// Read a file
const fileResponse = await fetch(
  '/api/ide/files/project-123/read?filePath=src/App.js',
);
const fileContent = await fileResponse.json();

// Write to a file
await fetch('/api/ide/files/project-123/write', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    filePath: 'src/App.js',
    content: 'console.log("Hello World");',
  }),
});

// Run a command
await fetch('/api/ide/command/project-123/run', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    command: 'npm install react',
  }),
});
```

### cURL

```bash
# List files
curl "http://localhost:3000/api/ide/files/project-123?directory=src"

# Read file
curl "http://localhost:3000/api/ide/files/project-123/read?filePath=src/App.js"

# Write file
curl -X POST "http://localhost:3000/api/ide/files/project-123/write" \
  -H "Content-Type: application/json" \
  -d '{"filePath": "src/App.js", "content": "console.log(\"Hello\");"}'

# Run command
curl -X POST "http://localhost:3000/api/ide/command/project-123/run" \
  -H "Content-Type: application/json" \
  -d '{"command": "npm install"}'
```

## Architecture

```
┌─────────────────┐    HTTP Requests    ┌─────────────────┐
│   Frontend      │ ──────────────────► │   Backend API   │
│   (IDE Client)  │                     │   (NestJS)      │
└─────────────────┘                     └─────────────────┘
                                                │
                                                ▼
                                       ┌─────────────────┐
                                       │   ECS Container │
                                       │   (Project)     │
                                       │   Port 8080     │
                                       └─────────────────┘
```

## Benefits

1. **Cost Efficient**: No persistent connections, only pay for actual usage
2. **Scalable**: Easy to add more API servers behind a load balancer
3. **Simple**: Standard HTTP requests, no WebSocket complexity
4. **Reliable**: HTTP retry mechanisms, better error handling
5. **Compatible**: Works with any HTTP client, no special libraries needed

## Future Considerations

If real-time features are needed in the future, we can implement:

- **Server-Sent Events (SSE)** for one-way real-time updates
- **Polling** for status updates
- **WebSocket on-demand** for specific real-time features only
