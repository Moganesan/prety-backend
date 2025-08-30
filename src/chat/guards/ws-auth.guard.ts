import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../../users/users.service';
import { Socket } from 'socket.io';

@Injectable()
export class WsAuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private userService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      const client: Socket = context.switchToWs().getClient<Socket>();
      
      // Check if user is already authenticated (for subsequent messages)
      if (client.data.user && client.data.userId) {
        console.log('✅ User already authenticated:', client.data.user.email);
        return true;
      }
      
      console.log('🔍 First-time authentication required...');
      const token = this.extractTokenFromSocket(client);

      console.log('🔍 Token extracted:', token ? 'Found' : 'Not found');

      if (!token) {
        console.error('❌ No token provided');
        throw new UnauthorizedException('No token provided');
      }

      console.log('🔑 Verifying JWT token...');
      const payload = await this.jwtService.verifyAsync(token, {
        algorithms: ['RS256'],
      });

      console.log('✅ JWT verified, payload:', { 
        sub: payload.sub, 
        email: payload.email, 
        fullname: payload.fullname 
      });

      console.log('👤 Looking up user with email:', payload.email);
      const user = await this.userService.getUserWithEmail(payload.email);

      if (!user) {
        console.error('❌ User not found for email:', payload.email);
        throw new UnauthorizedException('User not found');
      }

      console.log('✅ User found:', { id: user.id, email: user.email });

      // Attach user to socket for later use
      client.data.user = user;
      client.data.userId = user.id;

      console.log('🎯 Authentication successful for user:', user.id);
      return true;
    } catch (err) {
      console.error('❌ WebSocket authentication failed:', err.message);
      console.error('❌ Error details:', err);
      return false;
    }
  }

  private extractTokenFromSocket(client: Socket): string | undefined {
    // Try to get token from handshake auth (primary method)
    const token = client.handshake?.auth?.token;
    if (token) {
      return token;
    }

    // Try to get token from query parameters (fallback)
    const queryToken = client.handshake?.query?.token;
    if (typeof queryToken === 'string') {
      return queryToken;
    }

    // Try to get token from headers (another fallback)
    const authHeader = client.handshake?.headers?.authorization;
    if (authHeader) {
      const [type, headerToken] = authHeader.split(' ');
      return type === 'Bearer' ? headerToken : undefined;
    }

    return undefined;
  }
}
