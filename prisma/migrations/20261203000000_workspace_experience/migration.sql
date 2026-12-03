BEGIN;
CREATE TABLE "Company" (
  "id" TEXT PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "industry" TEXT,
  "website" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("businessId", "id"),
  UNIQUE ("businessId", "name")
);
ALTER TABLE "Contact" ADD COLUMN "companyId" TEXT;
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_businessId_companyId_fkey"
  FOREIGN KEY ("businessId", "companyId") REFERENCES "Company"("businessId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
CREATE TABLE "SavedView" (
  "id" TEXT PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "filters" JSONB NOT NULL,
  "position" INTEGER NOT NULL
);
CREATE INDEX "SavedView_businessId_userId_position_idx" ON "SavedView"("businessId", "userId", "position");
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Company','SavedView'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY leadloop_workspace ON public.%I AS RESTRICTIVE TO leadloop_tenant USING ("businessId" = nullif(current_setting(''leadloop.business_id'',true),'''')) WITH CHECK ("businessId" = nullif(current_setting(''leadloop.business_id'',true),''''))',t);
    EXECUTE format('CREATE POLICY leadloop_access ON public.%I TO leadloop_tenant USING (true) WITH CHECK (true)',t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO leadloop_tenant',t);
  END LOOP;
END $$;
COMMIT;
