import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) { }

  async findAll(): Promise<User[]> {
    return await this.prisma.user.findMany();
  }

  async validateUser(email: string, password: string): Promise<User> {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Check if user has a password (for OAuth users who might not have passwords)
    if (!user.password) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isEmailVerified) {
      throw new UnauthorizedException('Email not verified');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return user;
  }

  async createUser(
    fullname: string,
    email: string,
    password?: string,
    profile?: string,
  ): Promise<User> {

    return await this.prisma.user.create({
      data: {
        password: password ? await bcrypt.hash(password, 10) : null,
        fullname,
        email,
        profile,
        isEmailVerified: false,
      },
    });
  }

  async checkEmail(email: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });
    return !!user;
  }

  async getUserWithEmail(email: string): Promise<User> {
    return await this.prisma.user.findUnique({
      where: { email },
    });
  }

  async getUserById(id: string): Promise<User> {
    return await this.prisma.user.findUnique({
      where: { id },
    });
  }

  async updateUser(id: string, data: Partial<User>): Promise<User> {
    return await this.prisma.user.update({
      where: { id },
      data,
    });
  }

  async deleteUser(id: string): Promise<User> {
    return await this.prisma.user.delete({
      where: { id },
    });
  }

  async verifyEmail(email: string): Promise<User> {
    return await this.prisma.user.update({
      where: { email },
      data: { isEmailVerified: true },
    });
  }

  /**
   * Deduct credits from user's account
   * @param userId - User ID
   * @param amount - Amount of credits to deduct
   * @returns Updated user with new credit balance
   */
  async deductCredits(userId: string, amount: number): Promise<User> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new Error('User not found');
    }

    if (user.creditBalance < amount) {
      throw new Error(`Insufficient credits. Required: ${amount}, Available: ${user.creditBalance}`);
    }

    return await this.prisma.user.update({
      where: { id: userId },
      data: {
        creditBalance: {
          decrement: amount,
        },
      },
    });
  }

  /**
   * Add credits to user's account
   * @param userId - User ID  
   * @param amount - Amount of credits to add
   * @returns Updated user with new credit balance
   */
  async addCredits(userId: string, amount: number): Promise<User> {
    return await this.prisma.user.update({
      where: { id: userId },
      data: {
        creditBalance: {
          increment: amount,
        },
      },
    });
  }

  /**
   * Get user's current credit balance
   * @param userId - User ID
   * @returns Current credit balance
   */
  async getCreditBalance(userId: string): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { creditBalance: true },
    });

    if (!user) {
      throw new Error('User not found');
    }

    return user.creditBalance;
  }
}
