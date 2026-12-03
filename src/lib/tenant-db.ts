import { tenantPool } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

export const TENANT_ROLE = "leadloop_tenant";
export const tenantTables = [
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
] as const;
const delegates = new Set(tenantTables.map((t) => t[0].toLowerCase() + t.slice(1)));
type Options = {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
};
export type TenantDb = Pick<
  Prisma.TransactionClient,
  Uncapitalize<(typeof tenantTables)[number]>
> & {
  $transaction<T>(
    callback: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: Options,
  ): Promise<T>;
};

/** Each invocation is isolated in a single physical transaction. Never use
 * session-level SET (pooled connections can be assigned to another tenant).
 * Scope comes only from authenticated workspace selection or trusted ingress.
 * A failed SET ROLE/missing migration is an error, never a privileged fallback. */
export function tenantDb(businessId: string): TenantDb {
  if (!businessId || typeof businessId !== "string" || businessId.length > 200)
    throw new Error("Missing or invalid workspace scope");
  const transaction = <T>(
    callback: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: Options,
  ) =>
    tenantPool.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe('SET LOCAL ROLE "leadloop_tenant"');
        const [guard] = await tx.$queryRaw<
          { role: string; scope: string; active: boolean; policies: boolean; safeLogin: boolean }[]
        >`
   SELECT current_user::text AS role,set_config('leadloop.business_id', ${businessId}, true) AS scope,
    (SELECT count(*)=${tenantTables.length} AND bool_and(row_security_active(c.oid))
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname IN (${Prisma.join([...tenantTables])})) AS active,
    (SELECT count(*)=${tenantTables.length} FROM pg_policies
      WHERE schemaname='public' AND tablename IN (${Prisma.join([...tenantTables])})
      AND policyname='leadloop_workspace' AND permissive='RESTRICTIVE' AND 'leadloop_tenant'=ANY(roles)) AS policies,
    (SELECT NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
     FROM pg_roles WHERE rolname=session_user)
    AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND pg_has_role(session_user,c.relowner,'MEMBER'))
    AND NOT (has_table_privilege(session_user,'public."account"','SELECT') OR has_table_privilege(session_user,'public."session"','SELECT'))
    AS "safeLogin"
  `;
        if (
          !guard ||
          guard.role !== TENANT_ROLE ||
          guard.scope !== businessId ||
          !guard.active ||
          !guard.policies ||
          (process.env.TENANT_DATABASE_URL && !guard.safeLogin)
        )
          throw new Error("Tenant database isolation unavailable");
        return callback(tx);
      },
      { maxWait: 10000, timeout: 15000, ...options },
    );
  // Prisma delegates sometimes use generated symbols; make the exposed surface
  // explicit instead of passing through arbitrary properties from systemDb.
  return new Proxy(
    {},
    {
      get(_target, model) {
        if (model === "$transaction") return transaction;
        if (model === "then") return undefined;
        if (typeof model !== "string" || !delegates.has(model))
          throw new Error("Operation is unavailable on the tenant database");
        return new Proxy(
          {},
          {
            get(_delegate, method) {
              if (method === "then") return undefined;
              if (typeof method !== "string") throw new Error("Unsupported tenant database method");
              return (...args: unknown[]) =>
                transaction(async (tx) => {
                  const delegate = Reflect.get(tx, model);
                  const fn = Reflect.get(delegate, method);
                  if (typeof fn !== "function")
                    throw new Error("Unsupported tenant database method");
                  return Reflect.apply(fn, delegate, args);
                });
            },
          },
        );
      },
    },
  ) as TenantDb;
}

/** Deployment readiness verifies role activation and all protected tables.
 * Query runs with no meaningful business scope; failure must block release. */
export async function tenantRlsReady(): Promise<boolean> {
  return tenantDb("readiness-no-workspace").$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ role: string; active: boolean; safe: boolean }[]>`
   SELECT current_user::text AS role,
    (SELECT count(*)=${tenantTables.length} AND bool_and(row_security_active(c.oid))
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname IN (${Prisma.join([...tenantTables])})) AS active,
    NOT (has_table_privilege(current_user,'public."account"','SELECT')
      OR has_table_privilege(current_user,'public."session"','SELECT')
      OR has_table_privilege(current_user,'public."verification"','SELECT')
      OR has_schema_privilege(current_user,'public','CREATE')
      OR has_table_privilege(current_user,'public."RateBucket"','SELECT')
      OR has_table_privilege(current_user,'public."PushDevice"','SELECT')
      OR has_table_privilege(current_user,'public."WorkerHeartbeat"','SELECT')) AS safe
  `;
    return rows[0]?.role === TENANT_ROLE && rows[0].active && rows[0].safe;
  });
}
