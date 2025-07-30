/*
  Warnings:

  - Made the column `size` on table `File` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "File" ADD COLUMN     "isAsset" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "s3Key" TEXT,
ALTER COLUMN "content" DROP NOT NULL,
ALTER COLUMN "size" SET NOT NULL;

-- CreateIndex
CREATE INDEX "File_isAsset_idx" ON "File"("isAsset");
