-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "clusterName" TEXT,
ADD COLUMN     "deploymentStatus" TEXT,
ADD COLUMN     "publicUrl" TEXT,
ADD COLUMN     "taskArn" TEXT;
