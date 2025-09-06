import { Resolver, Query, Mutation, Args, Context } from '@nestjs/graphql';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from '@/auth/auth.service';
import { LoginInput } from '@/auth/dto/login.input';
import { Response } from 'express';
import { CreateAuthInput } from '@/auth/dto/create-auth.input';
import { VerifyEmail } from '@/auth/entities/verifyEmail.entity';
import { MailerService } from '@nestjs-modules/mailer';
import {
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Resolver()
export class AuthResolver {
  constructor(
    private readonly authService: AuthService,
    private jwtService: JwtService,
    private mailService: MailerService,
    private configService: ConfigService,
  ) { }

  @Mutation(() => String)
  async login(
    @Args('login', { type: () => LoginInput }) loginInput: LoginInput,
    @Context() ctx: { res: Response },
  ) {
    const user = await this.authService.validateUser(
      loginInput.email,
      loginInput.password,
    );

    const refresh_token = this.jwtService.sign(
      { sub: user.id, email: user.email, fullname: user.fullname, profile: user.profile, isEmailVerified: user.isEmailVerified },
      { expiresIn: '30d', algorithm: 'RS256' },
    );

    ctx.res.cookie('auth', refresh_token, {
      httpOnly: false,
      secure: false,
      path: '/',
      expires: new Date(Date.now() + 31 * 24 * 3600 * 1000),
      domain: this.configService.get('domain'),
    });

    return refresh_token;
  }

  @Query(() => VerifyEmail)
  async verifyEmail(@Args('token') token: string, @Context() ctx: { res: Response }): Promise<VerifyEmail> {
    try {
      const decoded = this.jwtService.verify(token, { algorithms: ['RS256'] });
      if (!decoded.emailVerification) {
        throw new UnauthorizedException('Email not verified');
      }
      // Mark email as verified
      const user = await this.authService.verifyEmail(decoded.email);


      const refresh_token = this.jwtService.sign(
        { sub: decoded.sub, email: decoded.email, fullname: decoded.fullname, profile: user.profile, isEmailVerified: true },
        { expiresIn: '30d', algorithm: 'RS256' },
      );

      ctx.res.cookie('auth', refresh_token, {
        httpOnly: false,
        secure: false,
        path: '/',
        expires: new Date(Date.now() + 31 * 24 * 3600 * 1000),
        domain: this.configService.get('domain'),
      });

      return { refresh_token };
    } catch (err) {
      console.log(err);
      throw new UnauthorizedException();
    }
  }

  @Mutation(() => Boolean)
  async signUp(@Args('signUp') signUpInput: CreateAuthInput) {
    const isRegistered = await this.authService.getUserWithEmail(signUpInput.email);

    if (isRegistered && isRegistered.isEmailVerified) {
      throw new ConflictException('Email already registered.');
    } else if (isRegistered && !isRegistered.isEmailVerified) {
      const verifyToken = this.jwtService.sign(
        {
          sub: isRegistered.id,
          email: isRegistered.email,
          fullname: isRegistered.fullname,
          emailVerification: true,
          iat: Date.now(),
        },
        { expiresIn: '1h', algorithm: 'RS256' },
      );
  
      const verificationURL = `${this.configService.get('frontend.url')}/login/verify/${verifyToken}`;
  
      try {
        await this.mailService.sendMail({
          to: signUpInput.email,
          from: '"Verify" <contact@spydroidapp.com>',
          subject: 'Verify Email',
          text: `${verifyToken}`,
          template: 'verify',
          context: {
            verification_url: verificationURL,
            user_email: signUpInput.email,
          },
        });
        return true;
      } catch (err) {
        console.log(err);
      }
    } else {
      const newUser = await this.authService.createUser(signUpInput.fullname, signUpInput.email, signUpInput.password);

    const verifyToken = this.jwtService.sign(
      {
        sub: newUser.id,
        email: newUser.email,
        fullname: newUser.fullname,
        emailVerification: true,
        iat: Date.now(),
      },
      { expiresIn: '1h', algorithm: 'RS256' },
    );

    const verificationURL = `${this.configService.get('frontend.url')}/login/verify/${verifyToken}`;

    try {
      await this.mailService.sendMail({
        to: signUpInput.email,
        from: '"Verify" <contact@spydroidapp.com>',
        subject: 'Verify Email',
        text: `${verifyToken}`,
        template: 'verify',
        context: {
          verification_url: verificationURL,
          user_email: signUpInput.email,
        },
      });
      return true;
      } catch (err) {
        console.log(err);
      }
    }
  }
}
