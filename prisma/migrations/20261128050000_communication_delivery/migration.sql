BEGIN;
ALTER TABLE "Communication" ADD COLUMN "recipient" TEXT, ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "nextAttemptAt" TIMESTAMP(3), ADD COLUMN "leaseExpiresAt" TIMESTAMP(3);
CREATE INDEX "Communication_status_nextAttemptAt_idx" ON "Communication"("status","nextAttemptAt");
COMMIT;
