/*
  Warnings:

  - The `deploymentStatus` column on the `Project` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('INITIALIZING', 'PENDING', 'RUNNING', 'STOPPED', 'FAILED', 'MODIFYING');

-- AlterTable
ALTER TABLE "Project" DROP COLUMN "deploymentStatus",
ADD COLUMN     "deploymentStatus" "ProjectStatus";
