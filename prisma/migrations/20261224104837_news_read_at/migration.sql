-- AlterTable
ALTER TABLE "NewsItem" ADD COLUMN     "readAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "NewsItem_readAt_idx" ON "NewsItem"("readAt");
