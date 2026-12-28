-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REPLIED');

-- CreateTable
CREATE TABLE "LinkedInConnection" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "company" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT '',
    "profileUrl" TEXT,
    "context" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'DRAFT',
    "opportunityId" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LinkedInConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LinkedInConnection_status_createdAt_idx" ON "LinkedInConnection"("status", "createdAt");

-- CreateIndex
CREATE INDEX "LinkedInConnection_sentAt_idx" ON "LinkedInConnection"("sentAt");
