import {
  CanActivate,
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '@/users/users.service';
import { GqlExecutionContext } from '@nestjs/graphql';
import { Request } from 'express';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private userService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = this.getRequest(context);
    const token = this.extractTokenFromHeader(request);


    if (!token) {
      throw new UnauthorizedException();
    }

    try {
      const payload = await this.jwtService.verifyAsync(token, {
        algorithms: ['RS256'],
      });

      const user = await this.userService.getUserWithEmail(payload.email);

      if (!user) {
        throw new UnauthorizedException();
      }

      request['user'] = user;
    } catch (err) {
      throw new UnauthorizedException();
    }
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

  private extractTokenFromHeader(request: Request): string | undefined {
    if (!request?.headers) {
      throw new UnauthorizedException('Bearer token  not provided');
    }
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
