import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

@Controller('auth')
export class AuthController {
  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}
  
  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth() {
    // Redirects to Google
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleAuthRedirect(@Req() req, @Res() res: Response) {
    if (!req.user.isEmailVerified) {
      const session: string = this.jwtService.sign(
        {
          email: req.user.email,
          isEmailVerified: true,
          profile: req.user.profile,
          iat: Date.now(),
        },
        { expiresIn: '1h', algorithm: 'RS256' },
      );
      const verificationURL = `${this.configService.get('frontend.url')}complete-signup?session=${session}&type=google&accessToken=${req.user.accessToken}`;

      res.redirect(verificationURL);
      return;
    }
    const accessToken = this.jwtService.sign(
      {
        sub: req.user.id,
        email: req.user.email,
        userName: req.user.userName,
        profile: req.user.profile,
      },
      { expiresIn: '30d', algorithm: 'RS256' },
    );

    res.cookie('auth', accessToken, {
      httpOnly: true,
      secure: true,
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      domain: this.configService.get('domain'),
    });
    return res.redirect(this.configService.get('frontend.url'));
  }
}
