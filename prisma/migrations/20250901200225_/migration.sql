/*
  Warnings:

  - Added the required column `period` to the `Pricing` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "Period" AS ENUM ('MONTHLY', 'YEARLY');

-- AlterTable
ALTER TABLE "Pricing" ADD COLUMN     "period" "Period" NOT NULL;
