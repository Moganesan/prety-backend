import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { ChatService } from './chat.service';
import { SendMessageDto } from './dto/send-message.dto';
import { WsAuthGuard } from './guards/ws-auth.guard';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  constructor(private readonly chatService: ChatService) {}

  handleConnection(client: Socket) {
    console.log(`🔌 Client connected: ${client.id}`);
    // Authentication will be handled by guards on each message
  }


  handleDisconnect(client: Socket) {
    console.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('join-project')
  @UseGuards(WsAuthGuard)
  async handleJoinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { projectId: string },
  ) {
    console.log(`🚪 Join project request for: ${data.projectId}`);
    
    // User is guaranteed to be authenticated by WsAuthGuard
    const userId = client.data.userId;
    const user = client.data.user;
    
    const roomName = `project-${data.projectId}`;
    await client.join(roomName);
    console.log(`👥 User ${user.email} (${userId}) joined project ${data.projectId}`);
    
    // Send current chat history
    try {
      const chatHistory = await this.chatService.getProjectChatHistory(userId, data.projectId);
      client.emit('chat-history', { messages: chatHistory, projectId: data.projectId });
      console.log(`📋 Sent ${chatHistory.length} messages to user ${user.email}`);
    } catch (error) {
      console.error('Error fetching chat history:', error);
      client.emit('error', { message: 'Failed to fetch chat history' });
    }
  }

  @SubscribeMessage('leave-project')
  async handleLeaveProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { projectId: string },
  ) {
    const roomName = `project-${data.projectId}`;
    await client.leave(roomName);
    console.log(`Client ${client.id} left project ${data.projectId}`);
  }

  @SubscribeMessage('send-message')
  @UseGuards(WsAuthGuard)
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { message: SendMessageDto },
  ) {
    console.log(`💬 Send message request: ${data.message.prompt.substring(0, 50)}...`);
    
    // User is guaranteed to be authenticated by WsAuthGuard
    const userId = client.data.userId;
    const user = client.data.user;
    
    try {
      // Send user message
      const userMessage = await this.chatService.sendUserMessage(userId, data.message);
      
      // Broadcast to project room or general room
      const roomName = data.message.projectId ? `project-${data.message.projectId}` : 'general';
      this.server.to(roomName).emit('new-message', {
        message: userMessage,
        type: 'user',
      });

      // Emit typing indicator for AI response
      this.server.to(roomName).emit('ai-typing', { 
        isTyping: true, 
        projectId: data.message.projectId 
      });

      // Trigger AI response
      await this.chatService.triggerAIResponse(userId, userMessage.id, data.message.projectId);
      
      // Note: AI response will be handled by the ECS webhook or polling
      // For now, we'll stop the typing indicator after a delay
      setTimeout(() => {
        this.server.to(roomName).emit('ai-typing', { 
          isTyping: false, 
          projectId: data.message.projectId 
        });
      }, 5000);

    } catch (error) {
      console.error('Error handling send message:', error);
      client.emit('error', { message: 'Failed to send message' });
    }
  }

  @SubscribeMessage('get-chat-history')
  @UseGuards(WsAuthGuard)
  async handleGetChatHistory(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { projectId?: string },
  ) {
    console.log(`📋 Get chat history request for project: ${data.projectId}`);
    
    // User is guaranteed to be authenticated by WsAuthGuard
    const userId = client.data.userId;
    
    try {
      const chatHistory = await this.chatService.getChatHistory(userId, data.projectId);
      client.emit('chat-history', { 
        messages: chatHistory, 
        projectId: data.projectId 
      });
    } catch (error) {
      console.error('Error fetching chat history:', error);
      client.emit('error', { message: 'Failed to fetch chat history' });
    }
  }

  // Method to notify clients of new AI responses (called from other services)
  async notifyAIResponse(projectId: string, aiMessage: any) {
    const roomName = projectId ? `project-${projectId}` : 'general';
    this.server.to(roomName).emit('new-message', {
      message: aiMessage,
      type: 'ai',
    });
    
    // Stop typing indicator
    this.server.to(roomName).emit('ai-typing', { 
      isTyping: false, 
      projectId 
    });
  }

  // Method to notify clients when AI starts processing
  async notifyAIProcessing(projectId: string) {
    const roomName = projectId ? `project-${projectId}` : 'general';
    this.server.to(roomName).emit('ai-typing', { 
      isTyping: true, 
      projectId 
    });
  }
}
