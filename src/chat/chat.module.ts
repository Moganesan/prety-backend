import { Module, forwardRef } from '@nestjs/common';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    PrismaModule, 
    forwardRef(() => import('../ecs/ecs.module').then(m => m.ECSModule)),
    AuthModule,
    UsersModule
  ],
  providers: [
    ChatService, 
    ChatGateway,
    {
      provide: 'ChatGateway',
      useFactory: (gateway) => gateway,
      inject: [ChatGateway],
    },
  ],
  exports: [ChatService, ChatGateway, 'ChatGateway'],
})
export class ChatModule {}
