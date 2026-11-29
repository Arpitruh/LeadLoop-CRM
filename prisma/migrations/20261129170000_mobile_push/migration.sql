BEGIN;
CREATE TABLE "PushDevice" (
  "endpointHash" TEXT PRIMARY KEY,
  "subscriptionCipher" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "businessId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "nextCheckAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PushDevice_businessId_userId_fkey" FOREIGN KEY ("businessId","userId") REFERENCES "Membership"("businessId","userId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PushDevice_nextCheckAt_idx" ON "PushDevice"("nextCheckAt");
CREATE INDEX "PushDevice_sessionId_idx" ON "PushDevice"("sessionId");
CREATE INDEX "PushDevice_businessId_userId_idx" ON "PushDevice"("businessId","userId");
REVOKE ALL ON public."PushDevice" FROM PUBLIC, leadloop_tenant;
COMMIT;
