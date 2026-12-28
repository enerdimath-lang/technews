-- CreateEnum
CREATE TYPE "StudyPace" AS ENUM ('WORKDAY', 'FULL_TIME');

-- AlterTable
ALTER TABLE "StudySession" ADD COLUMN     "moduleId" TEXT;

-- CreateTable
CREATE TABLE "CurriculumProgress" (
    "itemId" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CurriculumProgress_pkey" PRIMARY KEY ("itemId")
);

-- CreateTable
CREATE TABLE "StudyPlan" (
    "id" TEXT NOT NULL DEFAULT 'me',
    "pace" "StudyPace" NOT NULL DEFAULT 'WORKDAY',
    "startDay" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudyPlan_pkey" PRIMARY KEY ("id")
);
