import {
    CanActivate,
    Injectable,
    ExecutionContext,
    ForbiddenException,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { UsersService } from '@/users/users.service';
import { Request } from 'express';
import { User } from '@prisma/client';

@Injectable()
export class CreditBalanceGuard implements CanActivate {
    constructor(private userService: UsersService) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = this.getRequest(context);
        const user: any = request['user'];

        if (!user) {
            throw new ForbiddenException('User not authenticated');
        }

        // Get fresh user data to check current credit balance
        const currentUser = await this.userService.getUserById(user.id);

        if (!currentUser) {
            throw new ForbiddenException('User not found');
        }

        // Check if user has sufficient credits (minimum 0.5 credits required)
        const credit = Number((currentUser as any).creditBalance);
        console.log('💰 Credit balance:', credit);
        const hasSufficient = Number.isFinite(credit) && (credit + 1e-9) >= 0.5;
        if (!hasSufficient) {
            throw new ForbiddenException(
                `Insufficient credits. You have ${Number.isFinite(credit) ? credit : 0} credits remaining. ` +
                'Please purchase more credits to create or modify projects. Minimum 0.5 credits required.'
            );
        }

        // Update the request user object with fresh data
        request['user'] = currentUser;

        return true;
    }

    private getRequest(context: ExecutionContext): Request {
        // Support both REST and GraphQL
        if (context.getType() === 'http') {
            return context.switchToHttp().getRequest();
        }
        const gqlCtx = GqlExecutionContext.create(context);
        return gqlCtx.getContext().req;
    }
}
