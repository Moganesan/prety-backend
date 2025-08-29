/*
  Warnings:

  - The values [TEXT] on the enum `AIResponseType` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "AIResponseType_new" AS ENUM ('TOOL_CALL', 'GENERATION', 'COMPLETION');
ALTER TABLE "AIGeneration" ALTER COLUMN "response_type" TYPE "AIResponseType_new" USING ("response_type"::text::"AIResponseType_new");
ALTER TYPE "AIResponseType" RENAME TO "AIResponseType_old";
ALTER TYPE "AIResponseType_new" RENAME TO "AIResponseType";
DROP TYPE "AIResponseType_old";
COMMIT;
