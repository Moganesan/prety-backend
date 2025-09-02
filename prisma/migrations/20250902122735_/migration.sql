-- CreateEnum
CREATE TYPE "PaymentType" AS ENUM ('SUBSCRIPTION', 'CREDIT');

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "type" "PaymentType";

-- AlterTable
ALTER TABLE "Pricing" ADD COLUMN     "type" "PaymentType";
