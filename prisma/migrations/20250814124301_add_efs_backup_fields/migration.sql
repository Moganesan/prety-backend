-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "backup_s3_key" VARCHAR(255),
ADD COLUMN     "backup_status" VARCHAR(20),
ADD COLUMN     "last_backup_at" TIMESTAMP(3),
ADD COLUMN     "last_restore_at" TIMESTAMP(3),
ADD COLUMN     "restore_status" VARCHAR(20),
ADD COLUMN     "storage_path" VARCHAR(255);
