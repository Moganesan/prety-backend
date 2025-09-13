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
import { PaymentsService } from '@/payments/payments.service';
import { UsersService } from '@/users/users.service';
import { SubscriptionsService } from '@/subscriptions/subscriptions.service';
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

  constructor(
    private readonly chatService: ChatService,
    private readonly paymentsService: PaymentsService,
    private readonly usersService: UsersService,
    private readonly subscriptionsService: SubscriptionsService,
  ) { }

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

    // Require active subscription
    const isActive = await this.subscriptionsService.isActive(userId);
    if (!isActive) {
      client.emit('error', { message: 'No active subscription', code: 'NO_SUBSCRIPTION' });
      return;
    }

    console.log(`👤 User ${user.email} (${userId}) accessing project ${data.projectId}`);

    // If there is a pending tool call for this project, keep UI in typing state
    try {
      const pending = await this.chatService.hasPendingToolCall(userId, data.projectId);
      if (pending) {
        client.emit('ai-typing', {
          isTyping: true,
          projectId: data.projectId,
        });
      }
    } catch (e) {
      // ignore
    }

    // Send current chat history directly to this user only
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
    console.log(`👋 User leaving project ${data.projectId}`);
    // No room logic needed for single-user chat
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

    try {
      // Require active subscription
      const isActive = await this.subscriptionsService.isActive(userId);
      if (!isActive) {
        client.emit('error', { message: 'No active subscription', code: 'NO_SUBSCRIPTION' });
        return;
      }

      // Check current credit balance before accepting message
      const user = await this.usersService.getUserById(userId);
      const credit = Number(user?.creditBalance || 0);
      if (!Number.isFinite(credit) || (credit + 1e-9) < 0.5) {
        client.emit('error', {
          message: `Insufficient credits. You have ${Number.isFinite(credit) ? credit : 0} credits remaining. Minimum 0.5 required to chat.`,
          code: 'INSUFFICIENT_CREDITS'
        });
        return;
      }

      // Send user message
      const userMessage = await this.chatService.sendUserMessage(userId, data.message);

      // Send message only to this user (no broadcasting)
      client.emit('new-message', {
        message: userMessage,
        type: 'user',
      });

      // Emit AI typing indicator only to this user
      client.emit('ai-typing', {
        isTyping: true,
        projectId: data.message.projectId
      });

      // Trigger AI response
      await this.chatService.triggerAIResponse(userId, userMessage.id, data.message.projectId);

      // Stop the typing indicator after a delay (fallback)
      // setTimeout(() => {
      //   client.emit('ai-typing', { 
      //     isTyping: false, 
      //     projectId: data.message.projectId 
      //   });
      // }, 5000);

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
      // Require active subscription
      const isActive = await this.subscriptionsService.isActive(userId);
      if (!isActive) {
        client.emit('error', { message: 'No active subscription', code: 'NO_SUBSCRIPTION' });
        return;
      }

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

  // Method to notify specific user of new AI responses (called from other services)
  async notifyAIResponse(userId: string, aiMessage: any) {
    // Find the specific user's socket and send directly to them
    const userSocket = this.findUserSocket(userId);
    if (userSocket) {
      userSocket.emit('new-message', {
        message: aiMessage,
        type: 'ai',
      });
      // Manage typing indicator based on LLM stopReason / responseType
      const stopReason: string = (aiMessage as any)?.stopReason || '';
      const responseType: string = (aiMessage as any)?.responseType || '';
      if (stopReason === 'end_turn') {
        // Release typing when turn ends
        userSocket.emit('ai-typing', {
          isTyping: false,
          projectId: aiMessage.projectId
        });
      } else if (stopReason === 'tool_use' || responseType === 'TOOL_CALL') {
        // Keep/show typing while tools are being used
        userSocket.emit('ai-typing', {
          isTyping: true,
          projectId: aiMessage.projectId
        });
      }
    } else {
      console.log(`⚠️ User ${userId} socket not found for AI response notification`);
    }
  }

  // Method to notify specific user when AI starts processing
  async notifyAIProcessing(userId: string, projectId: string) {
    const userSocket = this.findUserSocket(userId);
    if (userSocket) {
      userSocket.emit('ai-typing', {
        isTyping: true,
        projectId
      });
    }
  }

  // Helper method to find a user's socket
  private findUserSocket(userId: string): Socket | null {
    for (const [socketId, socket] of this.server.sockets.sockets) {
      if (socket.data.userId === userId) {
        return socket;
      }
    }
    return null;
  }
}
