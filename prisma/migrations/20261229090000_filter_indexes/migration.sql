-- CreateIndex
CREATE INDEX "Opportunity_source_status_idx" ON "Opportunity"("source", "status");

-- CreateIndex
CREATE INDEX "StudySession_moduleId_day_idx" ON "StudySession"("moduleId", "day");

-- CreateIndex
CREATE INDEX "StudySession_learningItemId_idx" ON "StudySession"("learningItemId");

-- CreateIndex
CREATE INDEX "LinkedInConnection_opportunityId_idx" ON "LinkedInConnection"("opportunityId");
