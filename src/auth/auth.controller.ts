import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '@/users/users.service';

@Controller('auth')
export class AuthController {
  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
    private userService: UsersService,
  ) {}
  
  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth() {
    // Redirects to Google
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleAuthRedirect(@Req() req, @Res() res: Response) {

    const checkUser = await this.userService.checkEmail (req.user.email);
    if (!checkUser) {
      const newUser = await this.userService.createUser(req.user.email, `${req.user.firstName}${req.user.lastName?+" " + req.user.lastName:""}`, req.user.profile);
      const accessToken = this.jwtService.sign(
        {
          sub: newUser.id,
          email: newUser.email,
          username: newUser.username,
          profile: newUser.profile,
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
    const user = await this.userService.getUserWithEmail(req.user.email);
    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        username: user.username,
        profile: user.profile,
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
