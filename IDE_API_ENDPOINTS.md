# WebSocket IDE Documentation

This document describes the WebSocket-based IDE system for real-time file editing and command execution.

## Architecture

The IDE system uses WebSocket connections for real-time communication between:
- **Frontend**: Next.js app with CodeMirror editor
- **Backend**: NestJS API that provides WebSocket URLs
- **Container**: WebSocket server running in each project container

## Backend API Endpoints

### Base URL
```
http://your-backend-domain:3001/api/ide
```

### Get WebSocket URL
```http
GET /api/ide/websocket-url/{projectId}
```

**Response:**
```json
{
  "success": true,
  "wsUrl": "ws://13.127.180.7:8080",
  "projectId": "project-123"
}
```

### Get Container Status
```http
GET /api/ide/status/{projectId}
```

**Response:**
```json
{
  "success": true,
  "status": {
    "projectId": "project-123",
    "taskArn": "arn:aws:ecs:us-east-1:123456789012:task/abc123",
    "status": "RUNNING",
    "publicUrl": "http://13.127.180.7:80"
  }
}
```

## WebSocket Protocol

### Connection
Connect to the WebSocket URL provided by the backend:
```
ws://container-ip:8080
```

### Message Format
All messages use this format:
```json
{
  "type": "messageType",
  "payload": { ... },
  "requestId": "unique-id"
}
```

### Response Format
All responses include:
```json
{
  "type": "messageType",
  "requestId": "unique-id",
  "payload": { ... }
}
```

## WebSocket Operations

### 1. File Operations

#### List Files
**Request:**
```json
{
  "type": "listFiles",
  "payload": {
    "directory": "",
    "projectId": "project-123"
  },
  "requestId": "1"
}
```

**Response:**
```json
{
  "type": "listFiles",
  "requestId": "1",
  "payload": {
    "directory": "",
    "files": [
      {
        "name": "index.html",
        "type": "file",
        "path": "index.html",
        "size": 1024,
        "modified": "2024-01-15T10:30:00.000Z"
      }
    ]
  }
}
```

#### Read File
**Request:**
```json
{
  "type": "readFile",
  "payload": {
    "filePath": "src/index.js",
    "projectId": "project-123"
  },
  "requestId": "2"
}
```

**Response:**
```json
{
  "type": "readFile",
  "requestId": "2",
  "payload": {
    "filePath": "src/index.js",
    "content": "console.log('Hello World!');"
  }
}
```

#### Write File
**Request:**
```json
{
  "type": "writeFile",
  "payload": {
    "filePath": "src/index.js",
    "content": "console.log('Updated content');",
    "projectId": "project-123"
  },
  "requestId": "3"
}
```

**Response:**
```json
{
  "type": "writeFile",
  "requestId": "3",
  "payload": {
    "filePath": "src/index.js",
    "success": true
  }
}
```

#### Create File/Directory
**Request:**
```json
{
  "type": "createFile",
  "payload": {
    "filePath": "src/new-file.js",
    "projectId": "project-123",
    "isDirectory": false
  },
  "requestId": "4"
}
```

#### Delete File
**Request:**
```json
{
  "type": "deleteFile",
  "payload": {
    "filePath": "src/old-file.js",
    "projectId": "project-123"
  },
  "requestId": "5"
}
```

### 2. Command Execution

#### Run Command
**Request:**
```json
{
  "type": "runCommand",
  "payload": {
    "command": "npm install",
    "projectId": "project-123",
    "cwd": "src"
  },
  "requestId": "6"
}
```

**Response:**
```json
{
  "type": "runCommand",
  "requestId": "6",
  "payload": {
    "command": "npm install",
    "stdout": "added 1234 packages",
    "stderr": ""
  }
}
```

#### Build Project
**Request:**
```json
{
  "type": "buildProject",
  "payload": {
    "projectId": "project-123"
  },
  "requestId": "7"
}
```

#### Start Dev Server
**Request:**
```json
{
  "type": "startDevServer",
  "payload": {
    "projectId": "project-123"
  },
  "requestId": "8"
}
```

### 3. Utility Operations

#### Get Status
**Request:**
```json
{
  "type": "getStatus",
  "payload": {
    "projectId": "project-123"
  },
  "requestId": "9"
}
```

#### Ping
**Request:**
```json
{
  "type": "ping",
  "payload": {},
  "requestId": "10"
}
```

**Response:**
```json
{
  "type": "pong",
  "requestId": "10",
  "timestamp": 1642243200000
}
```

## Error Handling

Error responses follow this format:
```json
{
  "type": "error",
  "requestId": "unique-id",
  "error": "Error message describing what went wrong"
}
```

## Usage Examples

### JavaScript Client

```javascript
class IDEWebSocketClient {
  constructor(projectId) {
    this.projectId = projectId;
    this.ws = null;
    this.pendingRequests = new Map();
    this.requestId = 0;
  }

  async connect(wsUrl) {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(wsUrl);
      
      this.ws.onopen = () => {
        console.log('Connected to IDE WebSocket');
        resolve();
      };
      
      this.ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        this.handleMessage(message);
      };
      
      this.ws.onerror = reject;
    });
  }

  async sendMessage(type, payload) {
    const requestId = ++this.requestId;
    
    return new Promise((resolve, reject) => {
      this.pendingRequests.set(requestId, { resolve, reject });
      
      this.ws.send(JSON.stringify({
        type,
        payload,
        requestId
      }));
    });
  }

  handleMessage(message) {
    const { type, requestId, payload, error } = message;
    
    if (requestId && this.pendingRequests.has(requestId)) {
      const { resolve, reject } = this.pendingRequests.get(requestId);
      this.pendingRequests.delete(requestId);
      
      if (error) {
        reject(new Error(error));
      } else {
        resolve(payload);
      }
    }
  }

  async readFile(filePath) {
    const result = await this.sendMessage('readFile', {
      filePath,
      projectId: this.projectId
    });
    return result.content;
  }

  async writeFile(filePath, content) {
    return this.sendMessage('writeFile', {
      filePath,
      content,
      projectId: this.projectId
    });
  }
}
```

### React Hook

```javascript
import { useState, useEffect } from 'react';

const useIDE = (projectId) => {
  const [client, setClient] = useState(null);
  const [connected, setConnected] = useState(false);
  const [files, setFiles] = useState([]);

  useEffect(() => {
    const ideClient = new IDEWebSocketClient(projectId);
    setClient(ideClient);

    return () => {
      if (ideClient) {
        ideClient.disconnect();
      }
    };
  }, [projectId]);

  const connect = async () => {
    if (!client) return;
    
    try {
      // Get WebSocket URL from backend
      const response = await fetch(`/api/ide/websocket-url/${projectId}`);
      const data = await response.json();
      
      if (data.success) {
        await client.connect(data.wsUrl);
        setConnected(true);
      }
    } catch (error) {
      console.error('Failed to connect:', error);
    }
  };

  return { client, connected, files, connect };
};
```

## Security Considerations

1. **Authentication**: Implement proper authentication for WebSocket connections
2. **Authorization**: Verify users can only access their own projects
3. **Input Validation**: Validate all file paths and commands
4. **Rate Limiting**: Implement rate limiting to prevent abuse
5. **File Size Limits**: Set reasonable limits for file operations
6. **Command Restrictions**: Consider restricting certain dangerous commands

## Container Requirements

The Docker container must have:
- Node.js runtime
- WebSocket server on port 8080
- File system access to `/app/projects/{projectId}/template`
- Proper permissions for file operations

## Integration with CodeMirror

```javascript
import { EditorView, basicSetup } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';

const editor = new EditorView({
  doc: fileContent,
  extensions: [
    basicSetup,
    javascript(),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        // Auto-save via WebSocket
        ideClient.writeFile(filePath, update.state.doc.toString());
      }
    })
  ],
  parent: document.querySelector('#editor')
});
```
