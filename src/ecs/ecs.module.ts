import { Module, forwardRef } from '@nestjs/common';
import { ECSService } from './ecs.service';
import { ECSController } from './ecs.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { TemplatesModule } from '../templates/templates.module';
import { PaymentsModule } from '@/payments/payments.module';

@Module({
  imports: [
    PrismaModule,
    TemplatesModule,
    PaymentsModule,
    forwardRef(() => import('../chat/chat.module').then(m => m.ChatModule))
  ],
  controllers: [ECSController],
  providers: [ECSService],
  exports: [ECSService],
})
export class ECSModule { } 