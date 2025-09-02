import { Body, Controller, Headers, Post, Req, UseGuards } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { AuthGuard } from '@/auth/guards/auth.guard';
import { Request } from 'express';
import { IsInt, Min, IsOptional, IsString, IsObject, IsIn, IsUrl, IsEmail, isString } from 'class-validator';

class CreateOrderDto {
  @IsInt()
  @Min(1)
  amount: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  receipt?: string;

  @IsOptional()
  @IsObject()
  notes?: Record<string, any>;
}

class VerifyPaymentDto {
  @IsString()
  paymentId: string;

  @IsString()
  razorpayPaymentLinkId: string;

  @IsString()
  razorpayOrderId: string;

  @IsString()
  razorpayPaymentLinkStatus: string;
}

class CreatePaymentLinkDto {
  @IsString()
  plan: string;

  @IsIn(['MONTHLY', 'YEARLY'])
  @IsString()
  period: string;
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @UseGuards(AuthGuard)
  @Post('verify')
  async verify(@Body() body: VerifyPaymentDto) {
    return this.payments.verifySignatureAndMarkPaid({
      paymentId: body.paymentId,
      razorpayPaymentLinkId: body.razorpayPaymentLinkId,
      razorpayOrderId: body.razorpayOrderId,
      razorpayPaymentLinkStatus: body.razorpayPaymentLinkStatus,
    });
  }

  @UseGuards(AuthGuard)
  @Post('create-link')
  async createLink(@Req() req: Request, @Body() body: CreatePaymentLinkDto) {
    const user = (req as any).user;
    return this.payments.createPaymentLink(user.id, user.email, {
      plan: body.plan,
      period: body.period,
    });
  }

  @Post('webhook')
  async webhook(@Req() req: Request, @Headers('x-razorpay-signature') signature: string) {
    const rawBody = (req as any).rawBody || (req as any).body;
    const valid = this.payments.verifyWebhookSignature(rawBody, signature);
    if (!valid) {
      return { valid: false };
    }
    const result = await this.payments.processPaymentLinkWebhook(rawBody);
    return { valid: true, ...result };
  }
}


