import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { SubscriptionsService } from '@/subscriptions/subscriptions.service';

@Injectable()
export class SubscriptionGuard implements CanActivate {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const httpReq = context.switchToHttp().getRequest();
    const gqlCtx = GqlExecutionContext.create(context);
    const gqlReq = gqlCtx.getContext?.()?.req;
    const user = httpReq?.user || gqlReq?.user;
    if (!user) return false;
    const active = await this.subscriptions.isActive(user.id);
    if (!active) {
      throw new ForbiddenException('Active subscription required');
    }
    return true;
  }
}


