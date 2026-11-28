BEGIN;
CREATE TABLE "WorkspaceApiKey" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" TEXT NOT NULL,
 "prefix" TEXT NOT NULL,
 "tokenHash" TEXT NOT NULL UNIQUE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "revokedAt" TIMESTAMP(3),
 "lastUsedAt" TIMESTAMP(3)
);
CREATE INDEX "WorkspaceApiKey_businessId_idx" ON "WorkspaceApiKey"("businessId");
COMMIT;
