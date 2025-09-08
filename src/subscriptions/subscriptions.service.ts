import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { Period, Subscription, SubscriptionStatus } from '@prisma/client';

@Injectable()
export class SubscriptionsService {
  constructor(private readonly prisma: PrismaService) {}

  private addMonths(date: Date, months: number): Date {
    const result = new Date(date);
    result.setMonth(result.getMonth() + months);
    return result;
  }

  private addYears(date: Date, years: number): Date {
    const result = new Date(date);
    result.setFullYear(result.getFullYear() + years);
    return result;
  }

  async getActiveSubscription(userId: string): Promise<Subscription | null> {
    const now = new Date();
    return this.prisma.subscription.findFirst({
      where: { userId, status: 'ACTIVE', endAt: { gt: now } },
      orderBy: { endAt: 'desc' },
    });
  }

  async isActive(userId: string): Promise<boolean> {
    const sub = await this.getActiveSubscription(userId);
    return !!sub;
  }

  async activateOrExtendFromPayment(params: {
    userId: string;
    pricingId: string;
    period: Period;
    sourcePaymentId: string;
  }): Promise<Subscription> {
    const { userId, pricingId, period, sourcePaymentId } = params;
    const now = new Date();
    const existing = await this.getActiveSubscription(userId);

    let startAt: Date;
    let endAt: Date;

    if (existing) {
      startAt = existing.startAt;
      const base = existing.endAt > now ? existing.endAt : now;
      endAt = period === 'YEARLY' ? this.addYears(base, 1) : this.addMonths(base, 1);
    } else {
      startAt = now;
      endAt = period === 'YEARLY' ? this.addYears(now, 1) : this.addMonths(now, 1);
    }

    // Close any expired subscriptions
    await this.prisma.subscription.updateMany({
      where: { userId, endAt: { lte: now }, status: 'ACTIVE' },
      data: { status: 'EXPIRED' },
    });

    return this.prisma.subscription.create({
      data: {
        userId,
        pricingId,
        status: SubscriptionStatus.ACTIVE,
        startAt,
        endAt,
        sourcePaymentId,
      },
    });
  }

  /**
   * Policy: If the user already has an ACTIVE subscription with the same pricing,
   * do not create/extend a subscription (caller may credit instead).
   * If different pricing, cancel the old subscription and create a new one.
   */
  async createOrSwitchOnPurchase(params: {
    userId: string;
    pricingId: string;
    period: Period;
    sourcePaymentId: string;
  }): Promise<{ action: 'none' | 'created' | 'switched'; subscription?: Subscription }> {
    const { userId, pricingId, period, sourcePaymentId } = params;
    const now = new Date();

    // Proactively expire any ACTIVE subscriptions that have passed endAt
    await this.prisma.subscription.updateMany({
      where: { userId, status: 'ACTIVE', endAt: { lte: now } },
      data: { status: SubscriptionStatus.EXPIRED },
    });

    // Fetch latest ACTIVE subscription (may still be expired by timing, so we check endAt below too)
    const latestActive = await this.prisma.subscription.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { endAt: 'desc' },
    });


    if (latestActive) {
      const isStillActive = latestActive.endAt > now;
      if (isStillActive && latestActive.pricingId === pricingId) {
        // Same plan and not ended yet: do nothing (caller will add credit)
        console.log('same plan and not ended yet');
        return { action: 'none' };
      }
      if (isStillActive && latestActive.pricingId !== pricingId) {
        // Different plan and current not ended: cancel current and create new starting now
        console.log('different plan and current not ended');
        await this.prisma.subscription.update({
          where: { id: latestActive.id },
          data: { status: SubscriptionStatus.CANCELED, endAt: now },
        });

        const newEndAt = period === 'YEARLY' ? this.addYears(now, 1) : this.addMonths(now, 1);
        const newSub = await this.prisma.subscription.create({
          data: {
            userId,
            pricingId,
            status: SubscriptionStatus.ACTIVE,
            startAt: now,
            endAt: newEndAt,
            sourcePaymentId,
          },
        });
        console.log('switched', newSub);
        return { action: 'switched', subscription: newSub };
      }
      // If we are here, latestActive is considered ended; fall-through to create new
    }

    // No active (or ended): create new subscription
    const newEndAt = period === 'YEARLY' ? this.addYears(now, 1) : this.addMonths(now, 1);
    const created = await this.prisma.subscription.create({
      data: {
        userId,
        pricingId,
        status: SubscriptionStatus.ACTIVE,
        startAt: now,
        endAt: newEndAt,
        sourcePaymentId,
      },
    });

    console.log('action', 'created');
    return { action: 'created', subscription: created };
  }
}


