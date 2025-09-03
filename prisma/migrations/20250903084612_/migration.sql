-- AlterTable
ALTER TABLE "public"."Payment" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "public"."Pricing" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
