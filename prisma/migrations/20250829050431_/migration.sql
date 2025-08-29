/*
  Warnings:

  - You are about to drop the column `chatId` on the `AIGeneration` table. All the data in the column will be lost.

*/
-- DropForeignKey
ALTER TABLE "AIGeneration" DROP CONSTRAINT "AIGeneration_chatId_fkey";

-- AlterTable
ALTER TABLE "AIGeneration" DROP COLUMN "chatId",
ADD COLUMN     "userChatId" TEXT;

-- AddForeignKey
ALTER TABLE "AIGeneration" ADD CONSTRAINT "AIGeneration_userChatId_fkey" FOREIGN KEY ("userChatId") REFERENCES "user_chats"("id") ON DELETE SET NULL ON UPDATE CASCADE;
