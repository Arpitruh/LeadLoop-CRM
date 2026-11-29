-- Additive fields on already RLS-protected tables; no new data access grants.
ALTER TABLE "Contact" ADD COLUMN "whatsappOptInAt" TIMESTAMP(3),
 ADD COLUMN "whatsappOptInPhone" TEXT, ADD COLUMN "whatsappOptInSource" TEXT;
ALTER TABLE "Communication" ADD COLUMN "providerThreadId" TEXT, ADD COLUMN "providerMetadata" JSONB;
CREATE INDEX "Communication_businessId_leadId_providerThreadId_idx" ON "Communication"("businessId","leadId","providerThreadId");
