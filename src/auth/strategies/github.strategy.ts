import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile } from 'passport-github2';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class GithubStrategy extends PassportStrategy(Strategy, 'github') {
    constructor(private configService: ConfigService) {
        super({
            clientID: configService.get('githubOAuth.clientId'),
            clientSecret: configService.get('githubOAuth.clientSecret'),
            callbackURL: configService.get('githubOAuth.callbackUrl'),
            scope: ['user:email'],
        });
    }

    async validate(
        accessToken: string,
        refreshToken: string,
        profile: Profile,
        done: (error: any, user?: any, info?: any) => void,
    ): Promise<any> {
        const primaryEmail = (profile.emails && profile.emails[0]?.value) || undefined;
        const displayName = profile.displayName || profile.username || 'GitHub User';
        const avatarUrl = (profile.photos && profile.photos[0]?.value) || undefined;

        console.log(primaryEmail, displayName, avatarUrl);

        const user = {
            email: primaryEmail,
            firstname: displayName,
            lastname: '',
            profile: avatarUrl,
            accessToken,
            provider: 'github',
            providerId: profile.id,
        };

        done(null, user);
    }
}


