import { Module, forwardRef } from '@nestjs/common';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { WsAuthGuard } from './guards/ws-auth.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { PaymentsModule } from '@/payments/payments.module';
import { SubscriptionsModule } from '@/subscriptions/subscriptions.module';

@Module({
  imports: [
    PrismaModule,
    forwardRef(() => import('../ecs/ecs.module').then(m => m.ECSModule)),
    AuthModule, // AuthModule already provides JwtModule globally
    UsersModule,
    PaymentsModule,
    SubscriptionsModule,
  ],
  providers: [
    ChatService,
    ChatGateway,
    WsAuthGuard,
    {
      provide: 'ChatGateway',
      useFactory: (gateway) => gateway,
      inject: [ChatGateway],
    },
  ],
  exports: [ChatService, ChatGateway, 'ChatGateway'],
})
export class ChatModule { }
