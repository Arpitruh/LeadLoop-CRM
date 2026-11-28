-- The owner/system connection remains available for verified bootstrap and
-- cross-workspace maintenance. Request data access MUST SET LOCAL ROLE to the
-- non-login role inside the same transaction as its transaction-local tenant ID.
BEGIN;
DO $$
DECLARE role_id oid;
BEGIN
  SELECT oid INTO role_id FROM pg_roles WHERE rolname = 'leadloop_tenant';
  IF role_id IS NULL THEN
    CREATE ROLE leadloop_tenant NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
    SELECT oid INTO role_id FROM pg_roles WHERE rolname = 'leadloop_tenant';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE oid=role_id AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolcanlogin OR rolreplication))
    OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member=role_id)
    OR EXISTS (SELECT 1 FROM pg_class WHERE relowner=role_id)
    OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspowner=role_id) THEN
    RAISE EXCEPTION 'leadloop_tenant must be a standalone non-owner restricted role';
  END IF;
END $$;
GRANT leadloop_tenant TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO leadloop_tenant;

-- No policy matches an unset or empty transaction context.
-- Cover every businessId table including new commercial modules.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'Membership','Invitation','Contact','Lead','LeadTask','Note','LeadEvent',
    'Tag','PublicForm','FormSubmission','Pipeline','CustomField','AutomationRule',
    'AutomationRun','Communication','Product','SalesDocument','WorkspaceSubscription',
    'WorkspaceAudit','SalesPayment','WorkspaceApiKey','WorkspaceCustomRole'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY leadloop_workspace ON public.%I AS RESTRICTIVE TO leadloop_tenant USING ("businessId" = nullif(current_setting(''leadloop.business_id'',true),'''')) WITH CHECK ("businessId" = nullif(current_setting(''leadloop.business_id'',true),''''))',t);
    EXECUTE format('CREATE POLICY leadloop_access ON public.%I TO leadloop_tenant USING (true) WITH CHECK (true)',t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO leadloop_tenant',t);
  END LOOP;
END $$;
-- Append-only audit and subscriptions are not deletable by a tenant request.
REVOKE UPDATE, DELETE ON public."WorkspaceAudit" FROM leadloop_tenant;
REVOKE DELETE ON public."WorkspaceSubscription" FROM leadloop_tenant;

ALTER TABLE public."Business" ENABLE ROW LEVEL SECURITY;
CREATE POLICY leadloop_workspace ON public."Business" AS RESTRICTIVE TO leadloop_tenant
  USING (id = nullif(current_setting('leadloop.business_id',true),''))
  WITH CHECK (id = nullif(current_setting('leadloop.business_id',true),''));
CREATE POLICY leadloop_access ON public."Business" TO leadloop_tenant USING (true) WITH CHECK (true);
GRANT SELECT, UPDATE ON public."Business" TO leadloop_tenant;

-- Join table does not carry businessId. Both sides must be visible to the
-- tenant. Authenticated workspace members may read teammate profiles only.
ALTER TABLE public."LeadTag" ENABLE ROW LEVEL SECURITY;
CREATE POLICY leadloop_workspace ON public."LeadTag" AS RESTRICTIVE TO leadloop_tenant
  USING (EXISTS (SELECT 1 FROM public."Lead" l WHERE l.id="LeadTag"."leadId" AND l."businessId"=nullif(current_setting('leadloop.business_id',true),''))
     AND EXISTS (SELECT 1 FROM public."Tag" t WHERE t.id="LeadTag"."tagId" AND t."businessId"=nullif(current_setting('leadloop.business_id',true),'')))
  WITH CHECK (EXISTS (SELECT 1 FROM public."Lead" l WHERE l.id="LeadTag"."leadId" AND l."businessId"=nullif(current_setting('leadloop.business_id',true),''))
     AND EXISTS (SELECT 1 FROM public."Tag" t WHERE t.id="LeadTag"."tagId" AND t."businessId"=nullif(current_setting('leadloop.business_id',true),'')));
CREATE POLICY leadloop_access ON public."LeadTag" TO leadloop_tenant USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public."LeadTag" TO leadloop_tenant;

ALTER TABLE public."user" ENABLE ROW LEVEL SECURITY;
CREATE POLICY leadloop_workspace ON public."user" AS RESTRICTIVE FOR SELECT TO leadloop_tenant
  USING (EXISTS (SELECT 1 FROM public."Membership" m WHERE m."userId"="user".id AND m."businessId"=nullif(current_setting('leadloop.business_id',true),'')));
CREATE POLICY leadloop_access ON public."user" FOR SELECT TO leadloop_tenant USING (true);
GRANT SELECT ON public."user" TO leadloop_tenant;

-- Optional foreign references must also point into the current workspace.
CREATE POLICY leadloop_submission_links ON public."FormSubmission" AS RESTRICTIVE TO leadloop_tenant
  USING (true)
  WITH CHECK (("formId" IS NULL OR EXISTS (SELECT 1 FROM public."PublicForm" f WHERE f.id="FormSubmission"."formId" AND f."businessId"="FormSubmission"."businessId"))
    AND ("leadId" IS NULL OR EXISTS (SELECT 1 FROM public."Lead" l WHERE l.id="FormSubmission"."leadId" AND l."businessId"="FormSubmission"."businessId")));

-- No credential, session, verification or rate-bucket access for the tenant role.
REVOKE ALL ON public."account", public."session", public."verification", public."RateBucket" FROM leadloop_tenant;
COMMIT;
