-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NewsCategory" ADD VALUE 'CYBERSECURITY';
ALTER TYPE "NewsCategory" ADD VALUE 'INDIA_TECH';

-- AlterEnum
ALTER TYPE "OpportunityStatus" ADD VALUE 'FOLLOW_UP';

-- AlterTable
ALTER TABLE "NewsItem" ADD COLUMN     "talkingPoint" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "appliedAt" TIMESTAMP(3),
ADD COLUMN     "followedUpAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "DailyLog" (
    "day" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT '',
    "decision" TEXT NOT NULL DEFAULT '',
    "promise" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyLog_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "PracticeSession" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "promptId" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL,
    "transcript" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PracticeSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Debrief" (
    "id" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "callDay" TEXT NOT NULL,
    "wentWell" TEXT NOT NULL DEFAULT '',
    "hesitated" TEXT NOT NULL DEFAULT '',
    "betterAnswer" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Debrief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Win" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "project" TEXT NOT NULL DEFAULT '',
    "problem" TEXT NOT NULL,
    "fix" TEXT NOT NULL,
    "impact" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Win_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Profile" (
    "id" TEXT NOT NULL DEFAULT 'me',
    "resumeSummary" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectLink" (
    "key" TEXT NOT NULL,
    "demoUrl" TEXT,
    "repoUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectLink_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "PracticeSession_day_idx" ON "PracticeSession"("day");

-- CreateIndex
CREATE INDEX "Debrief_callDay_idx" ON "Debrief"("callDay");

-- CreateIndex
CREATE INDEX "Win_day_idx" ON "Win"("day");

-- CreateIndex
CREATE INDEX "Opportunity_status_appliedAt_idx" ON "Opportunity"("status", "appliedAt");

-- Listings already marked as applied start their three-day follow-up clock from when they were saved.
UPDATE "Opportunity" SET "appliedAt" = "createdAt" WHERE "status" = 'APPLIED';
