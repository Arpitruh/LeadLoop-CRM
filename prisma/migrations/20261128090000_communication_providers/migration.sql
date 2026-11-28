BEGIN;
ALTER TABLE "Communication" ADD COLUMN "provider" TEXT,
 ADD COLUMN "providerMessageId" TEXT,
 ADD COLUMN "providerTimestamp" TIMESTAMP(3),
 ADD COLUMN "providerStatusAt" TIMESTAMP(3),
 ADD COLUMN "requestId" TEXT;
CREATE UNIQUE INDEX "Communication_businessId_provider_providerMessageId_key" ON "Communication"("businessId","provider","providerMessageId");
CREATE UNIQUE INDEX "Communication_businessId_requestId_key" ON "Communication"("businessId","requestId");
CREATE INDEX "Communication_businessId_provider_status_providerStatusAt_idx" ON "Communication"("businessId","provider","status","providerStatusAt");
COMMIT;
