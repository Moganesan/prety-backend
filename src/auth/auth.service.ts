import { Injectable } from '@nestjs/common';
import { CreateAuthInput } from './dto/create-auth.input';
import { UpdateAuthInput } from './dto/update-auth.input';
import { UsersService } from '@/users/users.service';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';

@Injectable()
export class AuthService {
  constructor(
    private userService: UsersService,
    private jwtService: JwtService,
  ) { }

  async validateUser(email: string, password: string): Promise<User> {
    const user = await this.userService.validateUser(email, password);
    return user;
  }

  async createUser(
    fullname: string,
    email: string,
    password: string,
    profile?: string,
  ): Promise<User> {
    return await this.userService.createUser(
      fullname,
      email,
      password,
      profile,
    );
  }

  async checkEmail(email: string): Promise<boolean> {
    return await this.userService.checkEmail(email);
  }

  async getUserWithEmail(email: string): Promise<User> {
    return await this.userService.getUserWithEmail(email);
  }

  async verifyEmail(email: string): Promise<User> {
    return await this.userService.verifyEmail(email);
  }
}
