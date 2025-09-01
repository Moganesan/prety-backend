/*
  Warnings:

  - A unique constraint covering the columns `[name,period]` on the table `Pricing` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "Pricing_name_key";

-- CreateIndex
CREATE UNIQUE INDEX "Pricing_name_period_key" ON "Pricing"("name", "period");
