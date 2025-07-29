import { Resolver, Query, Mutation, Args, Context } from '@nestjs/graphql';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from '@/auth/auth.service';
import { Auth } from '@/auth/entities/auth.entity';
import { LoginInput } from '@/auth/dto/login.input';
import { Response } from 'express';
import { CreateAuthInput } from '@/auth/dto/create-auth.input';
import { VerifyEmail } from '@/auth/entities/verifyEmail.entity';
import { MailerService } from '@nestjs-modules/mailer';
import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

@Resolver()
export class AuthResolver {
  constructor(
    private readonly authService: AuthService,
    private jwtService: JwtService,
    private mailService: MailerService,
    private configService: ConfigService,
  ) {}

  @Mutation(() => String)
  async login(
    @Args('login', { type: () => LoginInput }) loginInput: LoginInput,
    @Context() ctx: { res: Response },
  ) {
    const user = await this.authService.validateUser(
      loginInput.identifier,
      loginInput.password,
    );

    const refresh_token = this.jwtService.sign(
      { sub: user.id, email: user.email, username: user.username },
      { expiresIn: '30d', algorithm: 'RS256' },
    );

    ctx.res.cookie('auth', refresh_token, {
      httpOnly: true,
      secure: false,
      expires: new Date(Date.now() + 31 * 24 * 3600 * 1000),
    });

    return refresh_token;
  }

  @Query(() => VerifyEmail)
  async verifyEmail(@Args('token') token: string): Promise<VerifyEmail> {
    try {
      const decoded = this.jwtService.verify(token, { algorithms: ['RS256'] });
      if (!decoded.emailVerification) {
        throw new UnauthorizedException('Email not verified');
      }

      // Mark email as verified
      await this.authService.verifyEmail(decoded.email);

      const session: string = this.jwtService.sign(
        {
          email: decoded.email,
          isEmailVerified: true,
          iat: Date.now(),
        },
        { expiresIn: '1h', algorithm: 'RS256' },
      );
      return { session };
    } catch (err) {
      console.log(err);
      throw new UnauthorizedException();
    }
  }

  @Mutation(() => String)
  async completeSignUp(
    @Args('completeSignUp', { type: () => CreateAuthInput })
    createUser: CreateAuthInput,
    @Context() ctx: { res: Response },
  ): Promise<string> {
    try {
      const decoded = this.jwtService.verify(createUser.session, {
        algorithms: ['RS256'],
      });
      if (!decoded.isEmailVerified) {
        throw new UnauthorizedException('Session verification failed');
      }

      const checkUser = await this.authService.checkEmail(decoded.email);

      if (checkUser) {
        throw new ConflictException('User already registered');
      }

      if (createUser.type == 'google') {
        const { data } = await axios.get(
          `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${createUser.accessToken}`,
        );

        if (!data?.email) throw new UnauthorizedException('Google Auth failed');

        const newUser = await this.authService.createUser(
          createUser.username,
          data.email,
          createUser.password,
          decoded.profile,
        );

        const accessToken = this.jwtService.sign(
          {
            sub: newUser.id,
            email: data.email,
            username: newUser.username,
          },
          { expiresIn: '30d', algorithm: 'RS256' },
        );

        ctx.res.cookie('auth', accessToken, {
          httpOnly: true,
          expires: new Date(Date.now() + 31 * 24 * 3600 * 1000),
          domain: this.configService.get('domain'),
        });

        return accessToken;
      }

      const newUser = await this.authService.createUser(
        createUser.username,
        decoded.email,
        createUser.password,
      );

      const accessToken = this.jwtService.sign(
        {
          sub: newUser.id,
          email: decoded.email,
          username: newUser.username,
          profile: newUser.profile,
        },
        { expiresIn: '30d', algorithm: 'RS256' },
      );
      ctx.res.cookie('auth', accessToken, {
        httpOnly: true,
        expires: new Date(Date.now() + 31 * 24 * 3600 * 1000),
        domain: this.configService.get('domain'),
      });

      return accessToken;
    } catch (err) {
      console.log(err);
      throw new BadRequestException(err);
    }
  }

  @Query(() => Boolean)
  async verifySession(@Args('session') session: string): Promise<boolean> {
    try {
      await this.jwtService.verify(session, {
        algorithms: ['RS256'],
      });

      return true;
    } catch (err) {
      throw new UnauthorizedException('Invalid session token');
    }
  }

  @Mutation(() => Boolean)
  async signUp(@Args('email') email: string) {
    const isRegistered = await this.authService.checkEmail(email);

    if (isRegistered) {
      throw new ConflictException('Email already registered.');
    }
    const verifyToken = this.jwtService.sign(
      {
        email: email,
        emailVerification: true,
        iat: Date.now(),
      },
      { expiresIn: '1h', algorithm: 'RS256' },
    );

    const verificationURL = `${this.configService.get('frontend.url')}/api/auth/verify?token=${verifyToken}`;

    try {
      await this.mailService.sendMail({
        to: email,
        from: '"Verify" <contact@spydroidapp.com>',
        subject: 'Verify Email',
        text: `${verifyToken}`,
        template: 'verify',
        context: {
          verification_url: verificationURL,
          user_email: email,
        },
      });
      return true;
    } catch (err) {
      console.log(err);
    }
  }
}
