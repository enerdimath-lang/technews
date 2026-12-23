-- CreateEnum
CREATE TYPE "NewsCategory" AS ENUM ('AI_MODELS', 'DEV_TOOLS', 'MARKETING_SEO', 'HYD_AP_INDIA');

-- CreateEnum
CREATE TYPE "RoleType" AS ENUM ('FULL_TIME', 'FREELANCE', 'CONTRACT', 'PART_TIME');

-- CreateEnum
CREATE TYPE "CompanySize" AS ENUM ('SMALL_STARTUP', 'MID_SIZE', 'ENTERPRISE');

-- CreateEnum
CREATE TYPE "OpportunityStatus" AS ENUM ('NEW', 'SAVED', 'APPLIED', 'INTERVIEWING', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ResourceType" AS ENUM ('VIDEO', 'REPO', 'DOCS', 'ARTICLE', 'PROJECT');

-- CreateEnum
CREATE TYPE "LearningStatus" AS ENUM ('TO_LEARN', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED');

-- CreateTable
CREATE TABLE "NewsItem" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "plainTitle" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "category" "NewsCategory" NOT NULL,
    "excerpt" TEXT NOT NULL DEFAULT '',
    "summaryBullets" TEXT[],
    "actionableTip" TEXT NOT NULL,
    "toolTags" TEXT[],
    "aiProcessed" BOOLEAN NOT NULL DEFAULT false,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "isBookmarked" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NewsItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Opportunity" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "roleType" "RoleType" NOT NULL DEFAULT 'FULL_TIME',
    "location" TEXT NOT NULL,
    "salaryOrRate" TEXT,
    "url" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "matchScore" INTEGER NOT NULL,
    "matchReason" TEXT NOT NULL,
    "skillsMatched" TEXT[],
    "companySizeTag" "CompanySize",
    "contactInfo" TEXT,
    "aiProcessed" BOOLEAN NOT NULL DEFAULT false,
    "status" "OpportunityStatus" NOT NULL DEFAULT 'NEW',
    "postedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningItem" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT,
    "track" TEXT NOT NULL,
    "resourceType" "ResourceType" NOT NULL DEFAULT 'ARTICLE',
    "tags" TEXT[],
    "status" "LearningStatus" NOT NULL DEFAULT 'TO_LEARN',
    "notes" TEXT NOT NULL DEFAULT '',
    "estimatedMinutes" INTEGER NOT NULL DEFAULT 45,
    "sortOrder" INTEGER NOT NULL DEFAULT 1000,
    "focusDay" TEXT,
    "newsItemId" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LearningItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudySession" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "learningItemId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudySession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BriefingNote" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rawContent" TEXT NOT NULL,
    "formattedSummary" TEXT[],
    "tags" TEXT[],
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BriefingNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CronRunLog" (
    "id" TEXT NOT NULL,
    "jobType" TEXT NOT NULL,
    "itemsFetched" INTEGER NOT NULL DEFAULT 0,
    "itemsSaved" INTEGER NOT NULL DEFAULT 0,
    "status" "RunStatus" NOT NULL,
    "errorMessage" TEXT,
    "ranAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CronRunLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginThrottle" (
    "ip" TEXT NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginThrottle_pkey" PRIMARY KEY ("ip")
);

-- CreateIndex
CREATE UNIQUE INDEX "NewsItem_url_key" ON "NewsItem"("url");

-- CreateIndex
CREATE INDEX "NewsItem_publishedAt_idx" ON "NewsItem"("publishedAt");

-- CreateIndex
CREATE INDEX "NewsItem_category_publishedAt_idx" ON "NewsItem"("category", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_url_key" ON "Opportunity"("url");

-- CreateIndex
CREATE INDEX "Opportunity_status_matchScore_idx" ON "Opportunity"("status", "matchScore");

-- CreateIndex
CREATE UNIQUE INDEX "LearningItem_newsItemId_key" ON "LearningItem"("newsItemId");

-- CreateIndex
CREATE INDEX "LearningItem_track_sortOrder_idx" ON "LearningItem"("track", "sortOrder");

-- CreateIndex
CREATE INDEX "StudySession_day_idx" ON "StudySession"("day");

-- CreateIndex
CREATE INDEX "BriefingNote_createdAt_idx" ON "BriefingNote"("createdAt");

-- CreateIndex
CREATE INDEX "CronRunLog_jobType_ranAt_idx" ON "CronRunLog"("jobType", "ranAt");

-- AddForeignKey
ALTER TABLE "StudySession" ADD CONSTRAINT "StudySession_learningItemId_fkey" FOREIGN KEY ("learningItemId") REFERENCES "LearningItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
