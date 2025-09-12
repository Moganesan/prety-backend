import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class GithubOauthGuard extends AuthGuard('github') {
    constructor(private readonly configService: ConfigService) {
        super();
    }

    getAuthenticateOptions(context: ExecutionContext) {
        const request = context.switchToHttp().getRequest();
        const frontendUrl = this.configService.get('frontend.url');
        const errorParam = request?.query?.error || 'access_denied';
        return {
            scope: ['user:email'],
            failureRedirect: `${frontendUrl}/login?oauth=github&error=${encodeURIComponent(errorParam)}`,
        } as any;
    }

    handleRequest(err: any, user: any, info: any, context: ExecutionContext) {
        const req = context.switchToHttp().getRequest();
        const res = context.switchToHttp().getResponse();
        const frontendUrl = this.configService.get('frontend.url');
        const errorParam = req?.query?.error || info?.message || 'access_denied';

        if (err || !user) {
            res.redirect(`${frontendUrl}/login?oauth=github&error=${encodeURIComponent(errorParam)}`);
            return null;
        }
        return user;
    }
}


