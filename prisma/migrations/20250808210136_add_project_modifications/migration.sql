-- CreateTable
CREATE TABLE "ProjectModification" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "modificationPrompt" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "changesSummary" TEXT,

    CONSTRAINT "ProjectModification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectModification_projectId_idx" ON "ProjectModification"("projectId");

-- CreateIndex
CREATE INDEX "ProjectModification_timestamp_idx" ON "ProjectModification"("timestamp");

-- AddForeignKey
ALTER TABLE "ProjectModification" ADD CONSTRAINT "ProjectModification_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
