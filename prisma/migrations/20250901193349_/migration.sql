-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "razorpayPaymentLinkId" TEXT,
ADD COLUMN     "razorpayPaymentLinkShortUrl" TEXT,
ADD COLUMN     "razorpayPaymentLinkStatus" VARCHAR(20);
