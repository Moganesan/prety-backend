import { Controller } from '@nestjs/common';

@Controller('api/chat')
export class ChatController {
  // This controller is kept minimal for potential future REST endpoints
  // All chat operations are handled via WebSocket (ChatGateway)
  constructor() {}
}