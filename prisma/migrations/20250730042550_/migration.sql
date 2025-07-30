/*
  Warnings:

  - Added the required column `aiModel` to the `Project` table without a default value. This is not possible if the table is not empty.
  - Added the required column `prompt` to the `Project` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "File" ALTER COLUMN "path" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "aiModel" TEXT NOT NULL,
ADD COLUMN     "buildStatus" TEXT,
ADD COLUMN     "buildUrl" TEXT,
ADD COLUMN     "cost" DOUBLE PRECISION,
ADD COLUMN     "prompt" TEXT NOT NULL,
ADD COLUMN     "tokensUsed" INTEGER;

-- CreateTable
CREATE TABLE "Build" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "buildUrl" TEXT,
    "logs" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "Build_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "Build" ADD CONSTRAINT "Build_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
