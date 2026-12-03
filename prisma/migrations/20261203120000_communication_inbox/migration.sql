BEGIN;
ALTER TABLE "Communication" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Communication" ADD COLUMN "linkedThreadId" TEXT;
CREATE UNIQUE INDEX "Communication_businessId_id_key" ON "Communication"("businessId","id");
CREATE INDEX "Communication_thread_lookup_idx" ON "Communication"("businessId","leadId","channel","linkedThreadId","createdAt");
CREATE INDEX "Communication_businessId_createdAt_id_idx" ON "Communication"("businessId","createdAt","id");
CREATE TABLE "CommunicationReceipt" (
  "businessId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "communicationId" TEXT NOT NULL,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommunicationReceipt_pkey" PRIMARY KEY ("businessId","userId","communicationId"),
  CONSTRAINT "CommunicationReceipt_businessId_userId_fkey" FOREIGN KEY ("businessId","userId") REFERENCES "Membership"("businessId","userId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CommunicationReceipt_businessId_communicationId_fkey" FOREIGN KEY ("businessId","communicationId") REFERENCES "Communication"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CommunicationReceipt_businessId_communicationId_idx" ON "CommunicationReceipt"("businessId","communicationId");
ALTER TABLE public."CommunicationReceipt" ENABLE ROW LEVEL SECURITY;
CREATE POLICY leadloop_workspace ON public."CommunicationReceipt" AS RESTRICTIVE TO leadloop_tenant
  USING ("businessId" = nullif(current_setting('leadloop.business_id',true),''))
  WITH CHECK ("businessId" = nullif(current_setting('leadloop.business_id',true),''));
CREATE POLICY leadloop_access ON public."CommunicationReceipt" TO leadloop_tenant USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public."CommunicationReceipt" TO leadloop_tenant;
COMMIT;
