# WebSocket Chat API Documentation

## Overview

This document describes the WebSocket API for the real-time chat system that integrates with AI-powered project containers. The chat system allows users to communicate with AI assistants for project modifications and receive real-time responses.

## WebSocket Connection

### Base URL

```
ws://localhost:3001  // Development
wss://your-backend-domain.com  // Production
```

### Authentication

All WebSocket connections require JWT authentication via the `auth` field in the connection options:

```javascript
import { io } from 'socket.io-client';

const socket = io('ws://localhost:3001', {
  auth: {
    token: 'your-jwt-token', // Get from cookies or localStorage
  },
  transports: ['websocket', 'polling'],
  autoConnect: true,
  reconnection: true,
});
```

## Event Types

### 1. Connection Events

#### `connect`

Fired when the WebSocket connection is established.

```javascript
socket.on('connect', () => {
  console.log('Connected with ID:', socket.id);
});
```

#### `disconnect`

Fired when the WebSocket connection is lost.

```javascript
socket.on('disconnect', (reason) => {
  console.log('Disconnected:', reason);
});
```

#### `connect_error`

Fired when connection fails (usually authentication issues).

```javascript
socket.on('connect_error', (error) => {
  console.error('Connection error:', error.message);
});
```

### 2. Project Room Management

#### `join-project` (Client → Server)

Join a specific project's chat room to receive its messages.

**Payload:**

```javascript
socket.emit('join-project', {
  projectId: 'project-uuid-here',
});
```

**Authentication:** Required (WsAuthGuard)

**Response:** Automatically sends `chat-history` event with existing messages.

#### `leave-project` (Client → Server)

Leave a project's chat room.

**Payload:**

```javascript
socket.emit('leave-project', {
  projectId: 'project-uuid-here',
});
```

### 3. Chat Messages

#### `send-message` (Client → Server)

Send a new message to the AI assistant.

**Payload:**

```javascript
socket.emit(
  'send-message',
  {
    message: {
      prompt: 'Your message to the AI',
      projectId: 'project-uuid-here', // Optional for general chat
    },
  },
  (acknowledgment) => {
    // Acknowledgment callback
    if (acknowledgment.ok) {
      console.log('Message sent successfully:', acknowledgment.messageId);
    } else {
      console.error('Message failed:', acknowledgment.error);
    }
  },
);
```

**Authentication:** Required (WsAuthGuard)

**Acknowledgment Response:**

```javascript
{
  ok: boolean,
  messageId?: string,  // If successful
  error?: string       // If failed
}
```

**Triggers:**

- `new-message` event with user message
- `ai-typing` event (isTyping: true)
- AI processing in ECS container
- Eventually `new-message` event with AI response

#### `get-chat-history` (Client → Server)

Request chat history for a project.

**Payload:**

```javascript
socket.emit('get-chat-history', {
  projectId: 'project-uuid-here', // Optional - omit for all messages
});
```

**Authentication:** Required (WsAuthGuard)

**Response:** Sends `chat-history` event.

### 4. Real-time Updates (Server → Client)

#### `chat-history`

Receives chat history when joining a project or requesting history.

```javascript
socket.on('chat-history', (data) => {
  console.log(`Received ${data.messages.length} messages`);
  console.log('Project ID:', data.projectId);

  // data.messages is an array of ChatMessage objects
  data.messages.forEach((message) => {
    console.log(`${message.type}: ${message.content}`);
  });
});
```

**Data Structure:**

```javascript
{
  messages: ChatMessage[],
  projectId?: string
}
```

#### `new-message`

Receives new messages (both user and AI messages).

```javascript
socket.on('new-message', (data) => {
  console.log(`New ${data.type} message:`, data.message);

  // Add to your messages array
  setMessages((prev) => [...prev, data.message]);
});
```

**Data Structure:**

```javascript
{
  message: ChatMessage,
  type: 'user' | 'ai'
}
```

#### `ai-typing`

Indicates when AI is processing a response.

```javascript
socket.on('ai-typing', (data) => {
  console.log(`AI typing: ${data.isTyping}`);
  setIsAITyping(data.isTyping);
});
```

**Data Structure:**

```javascript
{
  isTyping: boolean,
  projectId?: string
}
```

#### `error`

Receives error messages from the server.

```javascript
socket.on('error', (data) => {
  console.error('Chat error:', data.message);
  showErrorToUser(data.message);
});
```

**Data Structure:**

```javascript
{
  message: string;
}
```

## Data Models

### ChatMessage

```javascript
interface ChatMessage {
  id: string;
  type: 'user' | 'ai';
  content: string;
  timestamp: Date;
  projectId?: string;
  userId: string;

  // AI-specific fields
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  cost?: number;
  responseType?: 'COMPLETION' | 'TOOL_CALL' | string;
}
```

### SendMessageDto

```javascript
interface SendMessageDto {
  prompt: string;
  projectId?: string;
}
```

## AI Processing Flow

### 1. User Sends Message

1. Client emits `send-message`
2. Server saves user message to database
3. Server emits `new-message` with user message
4. Server emits `ai-typing` (isTyping: true)
5. Server returns acknowledgment to client

### 2. AI Processing

**For Projects with Running Containers:**

1. Server calls ECS service to modify project
2. ECS service calls container's IDE API
3. Container processes AI request
4. Container sends response to `/api/ecs/llm-response` webhook

**For Projects without Containers:**

1. Server creates mock AI response for testing
2. Server immediately processes response

### 3. AI Response Delivery

1. Server receives AI response (via webhook or mock)
2. Server saves AI response to database
3. Server finds user's WebSocket connection
4. Server emits `new-message` with AI response
5. Server emits `ai-typing` (isTyping: false)

## Integration with ECS Containers

### Container Ready Webhook

When a project container starts, it calls:

```
POST /api/ecs/container-ready
{
  projectId: string,
  userId: string,
  publicIp?: string,
  publicUrl?: string,
  status: string,
  timestamp: string
}
```

### LLM Response Webhook

When a container completes AI processing, it calls:

```
POST /api/ecs/llm-response
{
  response: string | object,
  stopReason: string,
  model: string,
  projectId: string,
  userId: string,
  inputTokens: number,
  outputTokens: number,
  cost: number,
  responseType: 'COMPLETION' | 'TOOL_CALL'
}
```

This webhook automatically triggers WebSocket notifications to the user.

## Error Handling

### Common Error Scenarios

1. **Authentication Failure**
   - Event: `connect_error`
   - Message: "Authentication failed"
   - Action: Redirect to login

2. **Project Not Found**
   - Event: `error`
   - Message: "Project not found"
   - Action: Show error to user

3. **Container Not Running**
   - Fallback: Mock AI response for testing
   - Production: Error message about container status

4. **Network Issues**
   - Socket.IO handles automatic reconnection
   - Use `reconnection` and `reconnectionAttempts` options

## Example Implementation

### Basic Chat Hook

```javascript
import { io } from 'socket.io-client';
import { useEffect, useState, useCallback } from 'react';

export function useChatSocket({ projectId, token, onNewMessage, onError }) {
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!token) return;

    const newSocket = io('ws://localhost:3001', {
      auth: { token },
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
    });

    // Connection events
    newSocket.on('connect', () => {
      setIsConnected(true);
      newSocket.emit('join-project', { projectId });
    });

    newSocket.on('disconnect', () => {
      setIsConnected(false);
    });

    newSocket.on('connect_error', (error) => {
      onError?.(error.message);
    });

    // Chat events
    newSocket.on('new-message', onNewMessage);
    newSocket.on('error', (data) => onError?.(data.message));

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, [token, projectId]);

  const sendMessage = useCallback(
    (prompt) => {
      if (!socket?.connected || isLoading) return;

      setIsLoading(true);
      socket.emit('send-message', { message: { prompt, projectId } }, (ack) => {
        setIsLoading(false);
        if (!ack.ok) {
          onError?.(ack.error);
        }
      });
    },
    [socket, projectId, isLoading],
  );

  return { sendMessage, isConnected, isLoading };
}
```

### Usage in Component

```javascript
function ChatComponent({ projectId }) {
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [authToken, setAuthToken] = useState('');

  const { sendMessage, isConnected, isLoading } = useChatSocket({
    projectId,
    token: authToken,
    onNewMessage: (data) => {
      setMessages((prev) => [...prev, data.message]);
    },
    onError: (error) => {
      console.error('Chat error:', error);
    },
  });

  const handleSend = () => {
    if (newMessage.trim()) {
      sendMessage(newMessage.trim());
      setNewMessage('');
    }
  };

  return (
    <div>
      <div className="messages">
        {messages.map((msg) => (
          <div key={msg.id} className={`message ${msg.type}`}>
            <strong>{msg.type}:</strong> {msg.content}
          </div>
        ))}
      </div>
      <input
        value={newMessage}
        onChange={(e) => setNewMessage(e.target.value)}
        onKeyPress={(e) => e.key === 'Enter' && handleSend()}
        disabled={!isConnected || isLoading}
      />
      <button
        onClick={handleSend}
        disabled={!isConnected || isLoading || !newMessage.trim()}
      >
        {isLoading ? 'Sending...' : 'Send'}
      </button>
    </div>
  );
}
```

## Security Considerations

1. **JWT Authentication**: All WebSocket connections require valid JWT tokens
2. **User Isolation**: Users can only access their own projects and messages
3. **Input Validation**: All message content is validated on the server
4. **Rate Limiting**: Consider implementing rate limiting for message sending

## Performance Notes

1. **Connection Persistence**: WebSocket connections stay alive across component unmounts
2. **Automatic Reconnection**: Socket.IO handles reconnection automatically
3. **Message Deduplication**: Frontend should handle duplicate messages by checking message IDs
4. **Typing Indicators**: AI typing indicators automatically stop when responses arrive

## Debugging

### Enable Debug Logging

```javascript
localStorage.debug = 'socket.io-client:socket';
```

### Common Debug Scenarios

1. **Connection Issues**: Check JWT token validity and format
2. **Message Not Sending**: Verify `isConnected` state and authentication
3. **Missing Responses**: Check server logs for ECS container status
4. **Duplicate Messages**: Implement message deduplication using message IDs

## Rate Limits

- **Message Sending**: 1 message per second per user
- **Connection Attempts**: 10 attempts per minute
- **Project Joins**: 5 joins per minute per user

Contact the backend team for rate limit adjustments based on your use case.
