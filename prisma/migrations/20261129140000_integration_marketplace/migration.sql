BEGIN;
CREATE TABLE "WebhookEndpoint" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "host" TEXT NOT NULL,
  "urlCipher" TEXT NOT NULL,
  "secretCipher" TEXT NOT NULL,
  "events" TEXT[] NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "verifiedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WebhookEndpoint_businessId_id_key" UNIQUE ("businessId","id")
);
CREATE INDEX "WebhookEndpoint_businessId_enabled_idx" ON "WebhookEndpoint"("businessId","enabled");
CREATE TABLE "WebhookDelivery" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "endpointId" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseExpiresAt" TIMESTAMP(3),
  "lastHttpStatus" INTEGER,
  "lastError" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WebhookDelivery_businessId_endpointId_fkey" FOREIGN KEY ("businessId","endpointId") REFERENCES "WebhookEndpoint"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "WebhookDelivery_status_check" CHECK ("status" IN ('PENDING','SENDING','DELIVERED','FAILED','CANCELLED'))
);
CREATE INDEX "WebhookDelivery_status_nextAttemptAt_idx" ON "WebhookDelivery"("status","nextAttemptAt");
CREATE INDEX "WebhookDelivery_businessId_createdAt_idx" ON "WebhookDelivery"("businessId","createdAt");
CREATE INDEX "WebhookDelivery_businessId_endpointId_createdAt_idx" ON "WebhookDelivery"("businessId","endpointId","createdAt");
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['WebhookEndpoint','WebhookDelivery'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY leadloop_workspace ON public.%I AS RESTRICTIVE TO leadloop_tenant USING ("businessId" = nullif(current_setting(''leadloop.business_id'',true),'''')) WITH CHECK ("businessId" = nullif(current_setting(''leadloop.business_id'',true),''''))',t);
  EXECUTE format('CREATE POLICY leadloop_access ON public.%I TO leadloop_tenant USING (true) WITH CHECK (true)',t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO leadloop_tenant',t);
 END LOOP;
END $$;

-- Invoker rights preserve tenant RLS. Outbox writes commit with the lead
-- mutation itself (including API/CSV/automation/import paths), never network I/O.
CREATE FUNCTION public.leadloop_enqueue_webhooks() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE event_names text[] := ARRAY[]::text[];
DECLARE event_name text;
DECLARE prior_stage text := NULL;
DECLARE prior_pipeline_stage text := NULL;
BEGIN
 IF NEW."businessId" LIKE 'demo-business-%' THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW."deletedAt" IS NULL THEN event_names:=array_append(event_names,'lead.created'); END IF;
 ELSE
  IF NEW."deletedAt" IS NOT NULL AND OLD."deletedAt" IS NULL THEN
   event_names:=array_append(event_names,'lead.archived');
  ELSIF NEW."deletedAt" IS NULL AND OLD."deletedAt" IS NULL AND
      (OLD.stage IS DISTINCT FROM NEW.stage OR OLD."pipelineId" IS DISTINCT FROM NEW."pipelineId" OR OLD."pipelineStageId" IS DISTINCT FROM NEW."pipelineStageId") THEN
   event_names:=array_append(event_names,'lead.stage_changed');
  END IF;
  prior_stage:=OLD.stage::text;
  prior_pipeline_stage:=OLD."pipelineStageId";
 END IF;
 FOREACH event_name IN ARRAY event_names LOOP
  INSERT INTO public."WebhookDelivery" ("businessId","endpointId","event","payload","createdAt","nextAttemptAt")
  SELECT NEW."businessId",e.id,event_name,
    jsonb_build_object('leadId',NEW.id,'stage',NEW.stage::text,'previousStage',prior_stage,
       'pipelineId',NEW."pipelineId",'pipelineStageId',NEW."pipelineStageId",'previousPipelineStageId',prior_pipeline_stage),timezone('UTC',now()),timezone('UTC',now())
  FROM public."WebhookEndpoint" e
  WHERE e."businessId"=NEW."businessId" AND e.enabled AND e."verifiedAt" IS NOT NULL AND e."revokedAt" IS NULL AND event_name=ANY(e.events);
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER leadloop_webhook_outbox AFTER INSERT OR UPDATE OF stage,"pipelineId","pipelineStageId","deletedAt" ON public."Lead"
FOR EACH ROW EXECUTE FUNCTION public.leadloop_enqueue_webhooks();
COMMIT;
