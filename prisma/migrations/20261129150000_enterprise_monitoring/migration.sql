BEGIN;
CREATE TABLE "ApiMetricHour" (
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "hour" TIMESTAMP(3) NOT NULL,
  "route" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "requests" INTEGER NOT NULL DEFAULT 0,
  "clientErrors" INTEGER NOT NULL DEFAULT 0,
  "serverErrors" INTEGER NOT NULL DEFAULT 0,
  "totalMs" BIGINT NOT NULL DEFAULT 0,
  "maxMs" INTEGER NOT NULL DEFAULT 0,
  "le100" INTEGER NOT NULL DEFAULT 0,
  "le250" INTEGER NOT NULL DEFAULT 0,
  "le500" INTEGER NOT NULL DEFAULT 0,
  "le1000" INTEGER NOT NULL DEFAULT 0,
  "le2500" INTEGER NOT NULL DEFAULT 0,
  "gt2500" INTEGER NOT NULL DEFAULT 0,
  "lastServerErrorAt" TIMESTAMP(3),
  PRIMARY KEY ("businessId","hour","route","method")
);
CREATE INDEX "ApiMetricHour_hour_idx" ON "ApiMetricHour"("hour");
ALTER TABLE public."ApiMetricHour" ENABLE ROW LEVEL SECURITY;
CREATE POLICY leadloop_workspace ON public."ApiMetricHour" AS RESTRICTIVE TO leadloop_tenant
 USING ("businessId"=nullif(current_setting('leadloop.business_id',true),'')) WITH CHECK ("businessId"=nullif(current_setting('leadloop.business_id',true),''));
CREATE POLICY leadloop_access ON public."ApiMetricHour" TO leadloop_tenant USING (true) WITH CHECK (true);
GRANT SELECT,INSERT,UPDATE ON public."ApiMetricHour" TO leadloop_tenant;

CREATE TABLE "WorkerHeartbeat" (
 "name" TEXT NOT NULL PRIMARY KEY, "runId" TEXT NOT NULL,
 "startedAt" TIMESTAMP(3) NOT NULL, "finishedAt" TIMESTAMP(3),
 "lastSuccessfulAt" TIMESTAMP(3), "status" TEXT NOT NULL, "durationMs" INTEGER
);
REVOKE ALL ON public."WorkerHeartbeat" FROM PUBLIC, leadloop_tenant;

-- Partial indexes match hot active-lead/time-range and open-task predicates.
-- On a high-volume installation build these indexes concurrently in a
-- maintenance rollout before this migration (IF NOT EXISTS is idempotent).
CREATE INDEX IF NOT EXISTS "Lead_active_created_idx" ON "Lead"("businessId","createdAt" DESC,"id" DESC) WHERE "deletedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "Lead_active_assignee_created_idx" ON "Lead"("businessId","assignedToId","createdAt" DESC,"id" DESC) WHERE "deletedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "Lead_active_closed_idx" ON "Lead"("businessId","closedAt") WHERE "deletedAt" IS NULL AND "closedAt" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "LeadTask_open_due_idx" ON "LeadTask"("businessId","dueAt") WHERE status='OPEN';
CREATE INDEX IF NOT EXISTS "LeadTask_open_assignee_due_idx" ON "LeadTask"("businessId","assignedToId","dueAt") WHERE status='OPEN';

COMMIT;
