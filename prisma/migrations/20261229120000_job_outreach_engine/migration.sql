-- Global Job & Retainer Copilot. Every statement is safe to run twice.

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobTargetTrack" AS ENUM ('startup_fulltime', 'startup_retainer', 'agency_whitelabel', 'live_social_signal');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobRegion" AS ENUM ('US', 'UK', 'EU', 'GLOBAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobRemoteEligibility" AS ENUM ('worldwide_confirmed', 'contractor_friendly', 'eor_signal', 'check_required');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobLeadSource" AS ENUM ('yc_workatastartup', 'wellfound', 'greenhouse_lever', 'agency_directory', 'x_twitter_signal', 'funding_news', 'producthunt', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobCompanyStatus" AS ENUM ('discovered', 'enriched', 'draft_ready', 'approved', 'sent_initial', 'followup_1_sent', 'followup_2_sent', 'replied', 'interview_booked', 'completed_closed', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobEmailVerification" AS ENUM ('verified', 'likely_valid', 'unverified', 'bounced');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobLinkedInStatus" AS ENUM ('pending', 'connection_sent', 'connected', 'dm_sent', 'replied');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobMessageStatus" AS ENUM ('draft', 'approved', 'scheduled', 'sent', 'failed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "JobRunStatus" AS ENUM ('running', 'completed', 'partial_error');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "JobTargetCompany" (
    "id" UUID NOT NULL,
    "companyName" TEXT NOT NULL,
    "websiteUrl" TEXT NOT NULL,
    "targetTrack" "JobTargetTrack" NOT NULL DEFAULT 'startup_fulltime',
    "region" "JobRegion" NOT NULL DEFAULT 'GLOBAL',
    "timezone" TEXT NOT NULL DEFAULT 'America/New_York',
    "remoteEligibility" "JobRemoteEligibility" NOT NULL DEFAULT 'check_required',
    "source" "JobLeadSource" NOT NULL DEFAULT 'manual',
    "roleTitle" TEXT NOT NULL DEFAULT '',
    "jobUrl" TEXT,
    "companySize" TEXT,
    "daysOpen" INTEGER,
    "siteAuditInsight" TEXT,
    "loomVideoUrl" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "status" "JobCompanyStatus" NOT NULL DEFAULT 'discovered',
    "progressPercent" INTEGER NOT NULL DEFAULT 10,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enrichedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "initialSentAt" TIMESTAMP(3),
    "followup1SentAt" TIMESTAMP(3),
    "followup2SentAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobTargetCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "JobDecisionMaker" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "fullName" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL DEFAULT '',
    "workEmail" TEXT,
    "emailVerificationStatus" "JobEmailVerification" NOT NULL DEFAULT 'unverified',
    "linkedinUrl" TEXT,
    "linkedinStatus" "JobLinkedInStatus" NOT NULL DEFAULT 'pending',
    "linkedinConnectedAt" TIMESTAMP(3),
    "linkedinDmSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobDecisionMaker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "JobOutreachMessage" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "stepNumber" INTEGER NOT NULL,
    "subjectLine" TEXT NOT NULL,
    "emailBody" TEXT NOT NULL,
    "linkedinConnectionNote" TEXT NOT NULL DEFAULT '',
    "linkedinFollowupDm" TEXT NOT NULL DEFAULT '',
    "scheduledSendAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "status" "JobMessageStatus" NOT NULL DEFAULT 'draft',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobOutreachMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "JobAutomationRunLog" (
    "id" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "companiesCollected" INTEGER NOT NULL DEFAULT 0,
    "emailsEnriched" INTEGER NOT NULL DEFAULT 0,
    "emailsApproved" INTEGER NOT NULL DEFAULT 0,
    "emailsSent" INTEGER NOT NULL DEFAULT 0,
    "followupsSent" INTEGER NOT NULL DEFAULT 0,
    "linkedinCompleted" INTEGER NOT NULL DEFAULT 0,
    "repliesReceived" INTEGER NOT NULL DEFAULT 0,
    "sendFailures" INTEGER NOT NULL DEFAULT 0,
    "runStatus" "JobRunStatus" NOT NULL DEFAULT 'running',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobAutomationRunLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "JobTargetCompany_websiteUrl_key" ON "JobTargetCompany"("websiteUrl");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobTargetCompany_status_discoveredAt_idx" ON "JobTargetCompany"("status", "discoveredAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobTargetCompany_targetTrack_region_status_idx" ON "JobTargetCompany"("targetTrack", "region", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobTargetCompany_discoveredAt_idx" ON "JobTargetCompany"("discoveredAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobTargetCompany_approvedAt_idx" ON "JobTargetCompany"("approvedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobTargetCompany_repliedAt_idx" ON "JobTargetCompany"("repliedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobDecisionMaker_companyId_idx" ON "JobDecisionMaker"("companyId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobDecisionMaker_linkedinStatus_createdAt_idx" ON "JobDecisionMaker"("linkedinStatus", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobDecisionMaker_linkedinConnectedAt_idx" ON "JobDecisionMaker"("linkedinConnectedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobDecisionMaker_workEmail_idx" ON "JobDecisionMaker"("workEmail");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobOutreachMessage_status_scheduledSendAt_idx" ON "JobOutreachMessage"("status", "scheduledSendAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobOutreachMessage_sentAt_idx" ON "JobOutreachMessage"("sentAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobOutreachMessage_contactId_idx" ON "JobOutreachMessage"("contactId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "JobOutreachMessage_companyId_stepNumber_key" ON "JobOutreachMessage"("companyId", "stepNumber");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "JobAutomationRunLog_date_key" ON "JobAutomationRunLog"("date");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "JobDecisionMaker" ADD CONSTRAINT "JobDecisionMaker_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "JobTargetCompany"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "JobOutreachMessage" ADD CONSTRAINT "JobOutreachMessage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "JobTargetCompany"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "JobOutreachMessage" ADD CONSTRAINT "JobOutreachMessage_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "JobDecisionMaker"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
