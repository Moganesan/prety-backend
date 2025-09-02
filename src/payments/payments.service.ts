import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/prisma/prisma.service';
import axios from 'axios';
import * as crypto from 'crypto';

interface CreateOrderInput {
  amount: number; // in smallest unit
  currency: string;
  receipt?: string;
  notes?: Record<string, any>;
}

interface CreatePaymentLinkInput {
  plan: string;
  period: string;
}

@Injectable()
export class PaymentsService {
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.keyId = this.config.get<string>('payments.razorpay.keyId');
    this.keySecret = this.config.get<string>('payments.razorpay.keySecret');
    this.webhookSecret = this.config.get<string>('payments.razorpay.webhookSecret');
  }

  async createPaymentLink(userId: string, email: string, input: CreatePaymentLinkInput) {
    const pricings = await this.prisma.pricing.findMany({
      where: { name: { equals: input.plan, mode: 'insensitive' }, period: input.period as any },
    });
    if (!pricings.length) {
      throw new BadRequestException('Plan not found');
    }
    const pricing = pricings[0];
    if (pricing.amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }

    const amountToCharge = pricing.period === 'YEARLY' ? pricing.amount * 12 : pricing.amount;

    const payment = await this.prisma.payment.create({
      data: {
        userId: userId,
        amount: amountToCharge,
        currency: pricing.currency || 'INR',
        notes: {
          plan: pricing.name,
          period: pricing.period,
          amount: amountToCharge,
        },
        pricingId: pricing.id,
      },
    });

    const auth = {
      username: this.keyId,
      password: this.keySecret,
    };

    const payload: any = {
      amount: amountToCharge,
      currency: pricing.currency || 'INR',
      description: pricing.description + "\n" + pricing.period || 'Payment',
      notes: {
        plan: pricing.name,
        period: pricing.period,
        amount: amountToCharge,
      },
      callback_url: this.config.get<string>('payments.razorpay.callbackUrl'),
      callback_method: 'get',
      customer: { email: email },
      // Ensure only email notifications are used
      notify: { sms: false, email: true },
    };

    const resp = await axios.post('https://api.razorpay.com/v1/payment_links', payload, { auth });
    const link = resp.data;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        razorpayPaymentLinkId: link.id,
        razorpayPaymentLinkShortUrl: link.short_url,
        razorpayPaymentLinkStatus: link.status,
      } as any,
    });

    return {
      paymentId: payment.id,
      linkId: link.id,
      shortUrl: link.short_url,
      status: link.status,
    };
  }

  async verifySignatureAndMarkPaid(args: {
    paymentId: string; // our payment row id
    razorpayPaymentLinkId: string;
    razorpayOrderId: string;
    razorpayPaymentLinkStatus: string;
  }) {
    const generatedSignature = crypto
      .createHmac('sha256', this.keySecret)
      .update(`${args.razorpayOrderId}|${args.razorpayPaymentLinkId}`)
      .digest('hex');

    const isValid = generatedSignature === args.razorpayPaymentLinkStatus;
    const payment = await this.prisma.payment.findUnique({
      where: { id: args.paymentId },
    });
    if (!payment) {
      throw new BadRequestException('Payment not found');
    }
    const updated = await this.prisma.payment.update({
      where: { id: args.paymentId },
      data: {
        status: isValid ? 'PAID' : 'FAILED',
        razorpayPaymentLinkId: args.razorpayPaymentLinkId,
        razorpayPaymentLinkStatus: args.razorpayPaymentLinkStatus,
      },
    });
    return { valid: isValid, payment: updated };
  }

  verifyWebhookSignature(rawBody: Buffer, receivedSignature: string) {
    const expected = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest('hex');
    return expected === receivedSignature;
  }

  async processPaymentLinkWebhook(rawBody: Buffer) {
    const data = JSON.parse(rawBody.toString('utf8'));
    console.log(data);
    const event: string = data?.event;
    const linkEntity = data?.payload?.payment_link?.entity || data?.payload?.payment_link;
    const linkId: string | undefined = linkEntity?.id;
    const paymentEntity = data?.payload?.payment?.entity;
    const razorpayPaymentId: string | undefined = paymentEntity?.id;
    const linkStatus: string | undefined = linkEntity?.status;

    if (!linkId) {
      return { processed: false, reason: 'missing_link_id' };
    }

    // Map Razorpay payment link events/statuses to our PaymentStatus
    let status: 'PAID' | 'FAILED' | 'ATTEMPTED' | 'CREATED' = 'ATTEMPTED';
    if (event === 'payment_link.paid' || linkStatus === 'paid') {
      status = 'PAID';
    } else if (
      event === 'payment_link.cancelled' ||
      event === 'payment_link.expired' ||
      linkStatus === 'cancelled' ||
      linkStatus === 'expired'
    ) {
      status = 'FAILED';
    }

    const payment = await this.prisma.payment.findFirst({
      where: { razorpayPaymentLinkId: linkId },
    });
    if (!payment) {
      return { processed: false, reason: 'payment_not_found', linkId };
    }

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: status as any,
        razorpayPaymentLinkStatus: linkStatus,
        notes: {
          ...(payment.notes as any || {}),
          rp_payment_id: razorpayPaymentId,
        } as any,
      },
    });

    return { processed: true, linkId, status };
  }
}


