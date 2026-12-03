// Deployment-only checks: compare all three DB URLs without printing secrets.
import pg from "pg";
import { postgresUrl } from "../src/lib/postgres-url.mjs";
import { pathToFileURL } from "node:url";
const REQUEST_ROLE = "leadloop_request";
const stripPooler = (host) => host.replace(/-pooler(?=\.)/, "");
export function releaseDatabaseConfig(env) {
  const direct = new URL(env.DIRECT_URL || env.DATABASE_URL_UNPOOLED || "");
  const runtime = new URL(env.DATABASE_URL || "");
  const tenant = new URL(env.TENANT_DATABASE_URL || "");
  if (![direct, runtime, tenant].every((u) => ["postgres:", "postgresql:"].includes(u.protocol)))
    throw new Error("PostgreSQL URLs required");
  if (
    !env.LEADLOOP_MIGRATION_HOST ||
    direct.hostname !== env.LEADLOOP_MIGRATION_HOST ||
    stripPooler(direct.hostname) !== direct.hostname
  )
    throw new Error("Migration endpoint does not match approved direct hostname");
  if (
    ![runtime, tenant].every(
      (u) =>
        stripPooler(u.hostname) === direct.hostname &&
        u.pathname === direct.pathname &&
        u.port === direct.port,
    )
  )
    throw new Error("Runtime, migration and tenant URLs must target the same database branch");
  if (
    env.VERCEL_ENV === "preview" &&
    (!env.LEADLOOP_PRODUCTION_DB_HOST || direct.hostname === env.LEADLOOP_PRODUCTION_DB_HOST)
  )
    throw new Error("Preview migration must target a verified non-production endpoint");
  if (
    decodeURIComponent(tenant.username) !== REQUEST_ROLE ||
    !tenant.password ||
    decodeURIComponent(tenant.password).length < 32 ||
    tenant.username === direct.username ||
    tenant.username === runtime.username
  )
    throw new Error("Separate restricted request credential required");
  return { direct, runtime, tenant };
}
const tables = [
  "Business",
  "Membership",
  "Invitation",
  "Contact",
  "Company",
  "SavedView",
  "Lead",
  "LeadTask",
  "TaskNotificationReceipt",
  "Note",
  "LeadEvent",
  "Tag",
  "LeadTag",
  "PublicForm",
  "FormSubmission",
  "Pipeline",
  "CustomField",
  "AutomationRule",
  "AutomationRun",
  "Communication",
  "CommunicationReceipt",
  "Product",
  "SalesDocument",
  "WorkspaceSubscription",
  "WorkspaceAudit",
  "SalesPayment",
  "WorkspaceApiKey",
  "WorkspaceCustomRole",
  "WebhookEndpoint",
  "WebhookDelivery",
  "ApiMetricHour",
  "user",
];
async function provision(config) {
  const admin = new pg.Client({
    connectionString: postgresUrl(config.direct.href),
    connectionTimeoutMillis: 15000,
  });
  await admin.connect();
  try {
    await admin.query("BEGIN");
    const existing = await admin.query(
      "SELECT rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit) AS safe FROM pg_roles WHERE rolname=$1",
      [REQUEST_ROLE],
    );
    if (!existing.rowCount) {
      const formatted = await admin.query(
        "SELECT format('CREATE ROLE leadloop_request LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD %L', $1::text) AS statement",
        [decodeURIComponent(config.tenant.password)],
      );
      await admin.query(formatted.rows[0].statement);
    } else if (!existing.rows[0].safe)
      throw new Error("Existing request role has unsafe privileges");
    await admin.query("GRANT leadloop_tenant TO leadloop_request");
    await admin.query("COMMIT");
  } catch (err) {
    await admin.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    await admin.end();
  }
  const client = new pg.Client({
    connectionString: postgresUrl(config.tenant.href),
    connectionTimeoutMillis: 15000,
  });
  await client.connect();
  try {
    await client.query("BEGIN");
    const login = await client.query(
      `SELECT NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND pg_has_role(session_user,c.relowner,'MEMBER')) AND NOT (has_table_privilege(session_user,'public."account"','SELECT') OR has_table_privilege(session_user,'public."session"','SELECT') OR has_table_privilege(session_user,'public."verification"','SELECT') OR has_schema_privilege(session_user,'public','CREATE')) AS safe`,
    );
    if (!login.rows[0]?.safe) throw new Error("Unsafe dedicated request login");
    await client.query('SET LOCAL ROLE "leadloop_tenant"');
    const result = await client.query(
      `SELECT current_user='leadloop_tenant' AND (SELECT count(*)=$2 AND bool_and(row_security_active(c.oid)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[])) AND (SELECT count(*)=$2 FROM pg_policies WHERE schemaname='public' AND tablename=ANY($1::text[]) AND policyname='leadloop_workspace' AND permissive='RESTRICTIVE' AND 'leadloop_tenant'=ANY(roles)) AS safe`,
      [tables, tables.length],
    );
    if (!result.rows[0]?.safe) throw new Error("RLS policies unavailable");
    const heartbeat = await client.query(
      `SELECT NOT (has_table_privilege(current_user,'public."WorkerHeartbeat"','SELECT') OR has_table_privilege(current_user,'public."PushDevice"','SELECT')) AS safe`,
    );
    if (!heartbeat.rows[0]?.safe)
      throw new Error("Tenant role can access restricted platform data");
    const denied = await client.query('SELECT count(*)::int AS count FROM public."Business"');
    if (denied.rows[0].count !== 0) throw new Error("Unscoped tenant query returned records");
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const config = releaseDatabaseConfig(process.env);
    if (process.argv[2] === "provision") await provision(config);
    console.log(
      `Release DB ${process.argv[2] === "provision" ? "RLS and login verification" : "endpoint preflight"} passed`,
    );
  } catch {
    console.error(
      "Release database preflight or tenant provisioning failed. Check branch, role privileges and configured credentials.",
    );
    process.exitCode = 1;
  }
}
