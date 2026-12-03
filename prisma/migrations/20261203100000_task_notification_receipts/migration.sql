BEGIN;
ALTER TABLE "LeadTask" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX "LeadTask_businessId_id_key" ON "LeadTask"("businessId", "id");
CREATE TABLE "TaskNotificationReceipt" (
  "businessId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "eventKey" VARCHAR(100) NOT NULL,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TaskNotificationReceipt_pkey" PRIMARY KEY ("businessId","userId","taskId"),
  CONSTRAINT "TaskNotificationReceipt_businessId_userId_fkey" FOREIGN KEY ("businessId","userId") REFERENCES "Membership"("businessId","userId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TaskNotificationReceipt_businessId_taskId_fkey" FOREIGN KEY ("businessId","taskId") REFERENCES "LeadTask"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "TaskNotificationReceipt_businessId_taskId_idx" ON "TaskNotificationReceipt"("businessId","taskId");
ALTER TABLE public."TaskNotificationReceipt" ENABLE ROW LEVEL SECURITY;
CREATE POLICY leadloop_workspace ON public."TaskNotificationReceipt" AS RESTRICTIVE TO leadloop_tenant
  USING ("businessId" = nullif(current_setting('leadloop.business_id',true),''))
  WITH CHECK ("businessId" = nullif(current_setting('leadloop.business_id',true),''));
CREATE POLICY leadloop_access ON public."TaskNotificationReceipt" TO leadloop_tenant USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public."TaskNotificationReceipt" TO leadloop_tenant;
COMMIT;
