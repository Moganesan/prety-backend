import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '@/users/users.service';
import { GithubOauthGuard } from '@/auth/guards/github-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
    private userService: UsersService,
  ) { }

  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth() {
    // Redirects to Google
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleAuthRedirect(@Req() req, @Res() res: Response) {

    const checkUser = await this.userService.checkEmail(req.user.email);
    if (!checkUser) {
      const newUser = await this.userService.createUser(req.user.firstname, req.user.email, null, req.user.profile);
      const accessToken = this.jwtService.sign(
        {
          sub: newUser.id,
          email: newUser.email,
          fullname: newUser.fullname,
          profile: newUser.profile,
        },
        { expiresIn: '30d', algorithm: 'RS256' },
      );
      res.cookie('auth', accessToken, {
        httpOnly: false,
        secure: false,
        path: '/',
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        domain: this.configService.get('domain'),
      });
      return res.redirect(this.configService.get('frontend.url'));
    }
    const user = await this.userService.getUserWithEmail(req.user.email);
    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        fullname: user.fullname,
        profile: user.profile,
      },
      { expiresIn: '30d', algorithm: 'RS256' },
    );

    res.cookie('auth', accessToken, {
      httpOnly: false,
      secure: false,
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      domain: this.configService.get('domain'),
    });
    return res.redirect(this.configService.get('frontend.url'));
  }

  @Get('github')
  @UseGuards(GithubOauthGuard)
  async githubAuth() { }

  @Get('github/callback')
  @UseGuards(GithubOauthGuard)
  async githubAuthRedirect(@Req() req, @Res() res: Response) {
    const email = req.user.email;
    const fullname = req.user.firstname || req.user.displayName || 'GitHub User';
    const profile = req.user.profile || req.user.picture || null;

    console.log(email, fullname, profile);
    if (!email) {
      return res.redirect(this.configService.get('frontend.url'));
    }

    const exists = await this.userService.checkEmail(email);
    if (!exists) {
      const newUser = await this.userService.createUser(fullname, email, null, profile);
      const accessToken = this.jwtService.sign(
        { sub: newUser.id, email: newUser.email, fullname: newUser.fullname, profile: newUser.profile },
        { expiresIn: '30d', algorithm: 'RS256' },
      );
      res.cookie('auth', accessToken, {
        httpOnly: false,
        secure: false,
        path: '/',
        maxAge: 30 * 24 * 60 * 60 * 1000,
        domain: this.configService.get('domain'),
      });
      return res.redirect(this.configService.get('frontend.url'));
    }

    const user = await this.userService.getUserWithEmail(email);
    const accessToken = this.jwtService.sign(
      { sub: user.id, email: user.email, fullname: user.fullname, profile: user.profile },
      { expiresIn: '30d', algorithm: 'RS256' },
    );

    res.cookie('auth', accessToken, {
      httpOnly: false,
      secure: false,
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000,
      domain: this.configService.get('domain'),
    });
    return res.redirect(this.configService.get('frontend.url'));
  }
}
