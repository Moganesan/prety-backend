/*
  Warnings:

  - You are about to drop the column `prompt` on the `AIGeneration` table. All the data in the column will be lost.
  - You are about to drop the column `tokens` on the `AIGeneration` table. All the data in the column will be lost.
  - Added the required column `response_type` to the `AIGeneration` table without a default value. This is not possible if the table is not empty.
  - Changed the type of `response` on the `AIGeneration` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Made the column `projectId` on table `AIGeneration` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "AIResponseType" AS ENUM ('TOOL_CALL', 'TEXT');

-- DropForeignKey
ALTER TABLE "AIGeneration" DROP CONSTRAINT "AIGeneration_projectId_fkey";

-- AlterTable
ALTER TABLE "AIGeneration" DROP COLUMN "prompt",
DROP COLUMN "tokens",
ADD COLUMN     "chatId" TEXT,
ADD COLUMN     "input_tokens" INTEGER,
ADD COLUMN     "output_tokens" INTEGER,
ADD COLUMN     "response_type" "AIResponseType" NOT NULL,
DROP COLUMN "response",
ADD COLUMN     "response" JSONB NOT NULL,
ALTER COLUMN "projectId" SET NOT NULL;

-- CreateTable
CREATE TABLE "user_chats" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "prompt" TEXT NOT NULL,
    "projectId" TEXT,

    CONSTRAINT "user_chats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_chats_userId_idx" ON "user_chats"("userId");

-- AddForeignKey
ALTER TABLE "AIGeneration" ADD CONSTRAINT "AIGeneration_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIGeneration" ADD CONSTRAINT "AIGeneration_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "user_chats"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_chats" ADD CONSTRAINT "user_chats_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_chats" ADD CONSTRAINT "user_chats_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
