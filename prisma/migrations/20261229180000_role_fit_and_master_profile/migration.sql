-- AlterTable
ALTER TABLE "JobTargetCompany" ADD COLUMN     "jobDescription" TEXT,
ADD COLUMN     "fitScore" INTEGER,
ADD COLUMN     "fitReason" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "masterProfile" JSONB;
