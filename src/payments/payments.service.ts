import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/prisma/prisma.service';
import axios from 'axios';
import * as crypto from 'crypto';
import { SubscriptionsService } from '@/subscriptions/subscriptions.service';

interface CreateOrderInput {
  amount: number; // in smallest unit
  currency: string;
  receipt?: string;
  notes?: Record<string, any>;
}

interface CreatePaymentLinkInput {
  plan: string;
  period: string;
  currency?: string;
}

@Injectable()
export class PaymentsService {
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly subscriptions: SubscriptionsService,
  ) {
    this.keyId = this.config.get<string>('payments.razorpay.keyId');
    this.keySecret = this.config.get<string>('payments.razorpay.keySecret');
    this.webhookSecret = this.config.get<string>('payments.razorpay.webhookSecret');
  }

  private creditsPerUsd() { return Number(this.config.get<string>('payments.razorpay.creditsPerUsd') || 5); }

  usdFromPayment(amount: number, currency: string) {
    if (currency === 'USD') return amount / 100; // Razorpay smallest unit
    const rate = Number(this.config.get<string>('payments.razorpay.usdInrRate') || 86);
    if (currency === 'INR') return (amount / 100) / rate;
    return amount / 100; // fallback
  }

  async creditUserForPayment(userId: string, amount: number, currency: string) {
    const usd = this.usdFromPayment(amount, currency);
    const credits = this.toCredits(usd);
    return this.prisma.user.update({
      where: { id: userId },
      data: { creditBalance: { increment: credits } },
    });
  }

  toCredits(usd: number) { return usd * this.creditsPerUsd(); }

  async deductCreditsForUsd(userId: string, usdCost: number) {
    const usd = Math.max(0, Number(usdCost) || 0);
    if (usd === 0) {
      return this.prisma.user.findUnique({ where: { id: userId } });
    }
    const creditsToDeduct = this.toCredits(usd);
    return this.prisma.user.update({
      where: { id: userId },
      data: { creditBalance: { decrement: creditsToDeduct } },
    });
  }

  async createPaymentLink(userId: string, email: string, input: CreatePaymentLinkInput) {
    const pricings = await this.prisma.pricing.findMany({
      where: { 
        name: { equals: input.plan, mode: 'insensitive' }, 
        period: input.period as any,
        ...(input.currency ? { currency: input.currency } : {})
      },
    });
    if (!pricings.length) {
      throw new BadRequestException('Plan not found for the specified currency');
    }
    const pricing = pricings[0];
    if (pricing.amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }

    // Calculate amount to charge (multiply by 12 for yearly plans)
    const baseAmount = pricing.period === 'YEARLY' ? pricing.amount * 12 : pricing.amount;
    
    // Convert to paise for Razorpay (multiply by 100 for INR, keep as-is for USD)
    const currency = input.currency || pricing.currency || 'INR';
    const amountToCharge =  baseAmount * 100;

    const payment = await this.prisma.payment.create({
      data: {
        userId: userId,
        amount: amountToCharge,
        currency: currency,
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
      currency: currency,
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

    const updatedPayment = await this.prisma.payment.update({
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

    // On paid: if it's a subscription plan, follow policy
    // - Same active plan: do not add/extend subscription, credit instead
    // - Different plan: cancel old and create new subscription, no credit
    // - Non-subscription pricing: credit
    if (status === 'PAID') {
      try {
        const pricing = await this.prisma.pricing.findUnique({ where: { id: payment.pricingId } });
        if (pricing?.type === 'SUBSCRIPTION') {
          await this.subscriptions.createOrSwitchOnPurchase({
            userId: payment.userId,
            pricingId: payment.pricingId,
            period: pricing.period as any,
            sourcePaymentId: payment.id,
          });
            await this.creditUserForPayment(payment.userId, payment.amount, payment.currency);
        } else {
          await this.creditUserForPayment(payment.userId, payment.amount, payment.currency);
        }
      } catch (err) {
        console.error('Subscription/credit post-payment processing error:', err);
      }
    }

    return { processed: true, linkId, status };
  }
}


