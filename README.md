# LeadLoop CRM

I built LeadLoop to explore how a small business can keep contacts, leads, tasks and sales activity in one place. It is a Next.js CRM prototype with separate workspaces for owners and staff, a Kanban pipeline, reporting, invitations and public lead forms.

## Scope

**Included:** Authentication, contacts, leads, notes, tasks, public forms, signed partner integration, configurable pipelines and custom fields, four built-in workspace roles and named custom roles, CSV import/export, event-driven automation, communication history and email queue, sales documents and payments, advanced reports, intelligence, subscriptions, audit logs and scoped developer API keys.

**Not implemented:** full body/attachment inbox synchronization, WhatsApp template campaigns, live invoice payment collection and enterprise-scale validation. External email, AI and subscription providers require configuration and acceptance testing.

## Stack

- Next.js 16.4.6, React 19.3.1, TypeScript, Tailwind 4
- Better Auth 1.7.10, Prisma 7.10.1 with `@prisma/adapter-pg`, PostgreSQL
- dnd-kit, Recharts, Zod 4, libphonenumber-js

A committed `package-lock.json` and GitHub Actions workflow provide reproducible installs. CI runs Prisma migrations against disposable PostgreSQL 17, lint, typecheck, unit tests, tenant/workflow integration tests, production build, Playwright smoke tests, and HTTP health checks. **Passing CI does not prove production email delivery or live database migration status.** See [`README_UPDATES.md`](./README_UPDATES.md) and [`RELEASE_CHECKLIST.md`](./RELEASE_CHECKLIST.md).

## Local setup (WSL/Ubuntu recommended)

1. Install Node.js 22.12+ (Node 24 LTS recommended), npm, and Docker.
2. Run `docker compose up -d` to start a development-only PostgreSQL instance.
3. Copy `.env.example` to `.env` and generate a strong `BETTER_AUTH_SECRET` (e.g. `openssl rand -base64 48`).
4. `npm install`
5. `npm run db:generate`
6. `npm run db:deploy` — applies all checked-in migrations. Test on a disposable database before production.
7. `npm run dev`; open `http://localhost:3000`.
8. Sign up, get the verification link printed in the **development server log** (when Resend is not configured), verify it, sign in, and create the first workspace.
9. Optional: `npm run db:seed` seeds 5 fake leads into the first owner workspace; it does not create a demo-password account.

In production, set `RESEND_API_KEY` and `EMAIL_FROM` to a verified sending domain (or implement and verify an equivalent authorized transport). **Without working outbound email, signup verification, password reset, and invitations are blocked.** Do not treat a deployment marked READY as production-ready authentication.

## Run checks

```bash
npm run db:generate
npm run db:deploy
npm run lint
npm run typecheck
npm test
ALLOW_DB_INTEGRATION_TESTS=1 npm run test:integration  # disposable database only
npm run build
npx playwright install chromium
npm run test:e2e
npm run smoke
# With the app running against a disposable local DB:
node scripts/smoke-demo.mjs
```

`npm run test:e2e` requires a runnable local application and database. CI installs from the committed lockfile with `npm ci`, deploys migrations to disposable PostgreSQL, and exercises the database-backed workflow suite. Live authenticated end-to-end acceptance is a separate release gate.

## Database boundaries

- The authenticated business context comes from Better Auth sessions and an existing Membership, never a caller-supplied `businessId`.
- Staff see and update only assigned leads; managers, admins and owners have permission-scoped access within their own business.
- Public submissions are assigned to the correct form business and start unassigned.
- Lead/contact create and audit stage transitions are transactional.
- PostgreSQL RLS enforces workspace boundaries in scoped application queries. The application still enforces per-user permissions and lead assignment.

## Public interactive demo

Choose **Try Demo** on the login page. No registration or outbound email is needed.
A temporary owner workspace is automatically populated with 14 fictional leads,
contacts, notes, follow-up tasks and pipeline history. Each visitor gets an opaque
HTTP-only session cookie, a separate workspace, and a one-hour expiry.
Demo visitors can edit sample CRM records; invitations, external messaging,
workspace switching/creation and settings writes are blocked on the server.
Reset demo creates a new sandbox. Expired workspaces are removed during subsequent
demo starts; allocation is rate-limited and capped at 80 concurrent workspaces.
No demo passwords or real customer records are used.

## Authentication & invitations

- Signup → verification link → login → workspace onboarding.
- Password reset uses Better Auth and your configured email provider.
- Owners invite members with staff, manager or admin roles by email; token hash is stored, tokens expire after 7 days, acceptance requires a verified matching account.
- Owners can remove staff; their leads become unassigned and open tasks are reassigned to owner.

## Sister's Magical Spoon

Read [`INTEGRATION.md`](./INTEGRATION.md) and the server-only example. The receiver exists but the external website still needs to be connected.

## Deploy to Vercel (after local checks pass)

1. Push the reviewed feature branch to the existing GitHub repository, WITHOUT `.env` or generated secrets, only when ready for the coordinated release.
2. Create Neon PostgreSQL databases for preview and production; use pooled `DATABASE_URL` and direct `DIRECT_URL`.
3. Confirm the checked-in migration is applied to the intended Neon database. The lockfile is already committed; never migrate a production database as part of a destructive test.
4. Set all required Vercel environment variables for each environment, including `BETTER_AUTH_URL` matching its HTTPS origin and a strong secret.
5. Run `prisma migrate deploy` on the target database before deploying a new schema and `prisma generate` during build. Never run destructive `db push` on production.
6. Verify email sender/domain, TLS, backup and restoration path, CSP and headers, basic throttling at the platform, and user access behavior.
7. Complete the acceptance checklist and production smoke tests before inviting real customers.

## MVP acceptance items to verify with a live DB

- [ ] A/B workspace isolation for all routes, including tasks and reports
- [ ] Signup/verify/reset/invitation acceptance
- [ ] Create lead/contact, log a note, assign, move, win/lose, archive
- [ ] Tasks overdue/today in configured timezone
- [ ] Public form rate/honeypot checks and legitimate submit
- [ ] Signed Sister's Magical Spoon delivery, retries, tampering and idempotency
- [ ] Desktop/mobile keyboard navigation, contrast, focus, error states
- [ ] Migrations, restore drill, CI, production deployment, monitoring

This is actual application source code, not a design mockup; verification and launch setup remain necessary. Start with [`DEPLOYMENT.md`](./DEPLOYMENT.md) and [`RELEASE_CHECKLIST.md`](./RELEASE_CHECKLIST.md).


## Deployment audit (2026-11-20)

- GitHub Actions verifies the code on disposable PostgreSQL; database-backed lead creation, contact normalization, assignment permissions, follow-up tasks, cross-tenant isolation, signed partner ingestion, and idempotent public forms are covered.
- Vercel project `leadloop-crm-staging` has a READY production build connected to `main`. Deployment Protection (Vercel Authentication) is enabled. A READY build **does not** imply that authenticated CRM operations have passed against the hosted database.
- Production Better Auth secrets and canonical URL settings were missing from Vercel and were configured separately from Preview during this audit. These settings apply on the next production deployment. Secret values are not stored here.
- The Vercel-managed Neon integration is distinct from the Neon projects visible through the connected Neon account; live schema and migration state need a scoped database check before release.
- **Release blocker:** No production outbound-email provider was configured at audit time. A safe free-tier transport and approved test inbox are required to verify signup, reset, and invitations.
- **Security:** Do not disable Vercel Deployment Protection merely to make smoke tests pass; use authenticated access when verifying the preview or production URLs.

## Phase 6.1 — Custom CRM configuration

Workspace owners can create and edit up to ten additional pipelines in Settings, with ordered, colored stages mapped to the five original sales reporting categories. The original Standard sales pipeline remains available for existing records and inbound public enquiries. Saved stages retain stable IDs and categories; removal is deliberately blocked to protect lead references and reporting history. Leads can be moved between pipelines from their detail page, and the Kanban board has a pipeline switcher.

Owners can define up to thirty lead and thirty contact fields (text, number, date, dropdown, checkbox, currency). Manual entry validates required and typed fields on the server. Existing contacts are not overwritten when a new lead reuses them; owners can edit contact values separately. Public form and partner ingestion remain compatible and may omit required custom fields. The Leads page supports pipeline and exact custom-field value filters. Demo workspaces include example configuration, but configuration writes remain disabled in public demos.

The new migration is additive and transactional. Vercel's production build runs checked-in Prisma migrations against its configured direct database connection before building the application; preview builds do not run migrations. A failed migration prevents publication, and the previous app remains compatible with the additive schema.

## Extended CRM modules (local release batch)

| Module | Implemented capabilities | Release requirements |
|---|---|---|
| Permissions | Owner, admin, manager and staff capability matrix; named custom roles; staff lead scope; owner-managed membership | Verify role boundaries with real users |
| CSV | Mapped import, validation preview, duplicate-submit protection, export with formula escaping | Test with representative files; limit 100 rows/28 KB per import and 5,000 rows per export |
| Automation | Lead-created/stage-changed rules, conditions, assignment, tasks, notes, durable runs and retries | Set `CRON_SECRET`; current Vercel cron runs daily at 01:00 UTC. Configure an appropriate authenticated scheduler for faster processing |
| Communications | Email drafts, scheduled outbound email, Notification Service status polling, WhatsApp Cloud text replies and webhooks, selected-label Gmail preview import | Configure Notification Service and `NOTIFICATION_TEMPLATE_CRM_MESSAGE`; confirm deliverability, recipient consent and opt-out behavior |
| Revenue | Products, quotes, invoices, conversion, partial payment ledger, printable documents and weighted forecasting | Verify currency, tax and document requirements before business use; payment records are manual, not processing payments |
| Intelligence | Business-scoped CRM insights; optional AI responses using aggregate metrics | Optional `OPENAI_API_KEY` and `OPENAI_MODEL`; disclose AI data processing and do not enter personal information in prompts |
| Subscriptions | Stripe checkout, portal and signed subscription webhooks; optional lead quotas | Configure `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`, register `/api/webhooks/stripe` and test in Stripe test mode first; configure `FREE_LEAD_LIMIT` and `PRO_LEAD_LIMIT` only when agreed |
| Hardening | Workspace audit trail, shared database rate limits on sensitive operations, readiness checks, expiring/revocable hashed API keys with read-only redacted lead access | Review security, backups, retention, load and monitoring; RLS requires the restricted role and deployment readiness verification |

Public demo visitors can explore seeded sample data across the new modules; billing, key creation, automation configuration and external email delivery are blocked. The repository contains additive migrations; review and apply them against a preview database before the coordinated release. Do not configure live Stripe, outbound email, or AI keys in public demos.

### Custom roles

Owners can create, edit and remove up to 30 named custom roles in Team. Assign them to existing teammates via the member role selector. Delegated privileges require workspace-wide lead and task access; no delegated privileges preserves staff scope. Owner-only billing and team administration cannot be delegated. Roles in use cannot be removed; role changes are audited and take effect on subsequent requests. New invitations use built-in roles, with custom assignment available after acceptance. The database enforces matching workspace IDs and staff-only custom-role assignment.

### Tenant integrity

Composite database foreign keys enforce matching business IDs for leads and contacts, lead tasks/notes/events, automation rules and runs, communications, sales documents and payment records. Migration validation stops on existing inconsistent rows; inspect and repair those deliberately before release. These write-time safeguards complement the RLS policies and per-user application authorization.


### Advanced communication providers

- Email: the existing Notification Service returns a notification ID on acceptance. LeadLoop stores it and polls the authenticated `GET /api/v1/notifications/:id` status endpoint. Sent means accepted by the email transport, not confirmed inbox delivery. Legacy records without provider IDs cannot be tracked retroactively. Owners can refresh statuses; the existing authenticated cron also polls a bounded batch.
- WhatsApp Cloud API: bind a single real workspace with `WHATSAPP_BUSINESS_ID`, phone-number ID, a supported explicit Graph version, access token, app secret, and verification token. Configure `/api/webhooks/whatsapp` as the Meta webhook and subscribe to message events. Only opted-in, non-opted-out contacts with a signed inbound text from the same number within 24 hours can receive a text reply. Ambiguous and unmatched contacts are skipped; status callbacks are signature-checked and never downgrade delivered/read states. An uncertain send is not automatically retried. No approved template broadcasts, media or paid campaign setup are included.
- Gmail: bind a single real workspace with `GMAIL_BUSINESS_ID`, an OAuth client ID/secret, a refresh token for a dedicated authorized mailbox with the Gmail read-only scope, and the ID of a custom label (`Label_...`). Owners can manually sync ten labeled inbound email previews per page. Only unique active lead matches are imported, with provider ID deduplication; full bodies, attachments, unrelated mail, outbound Gmail messages and mailbox changes are not stored. Google OAuth verification/consent and a dedicated mailbox must be configured separately; there is no self-service OAuth onboarding or multi-mailbox sync yet.
- Demo mode cannot send or sync through external providers. Credentials remain server-side. No live provider requests are part of local tests. Configure and test on an authorized staging workspace before the coordinated release.


### PostgreSQL RLS and database roles

The tenant migration enables restrictive policies on all 25 tenant-related tables, including membership, business records, commercial modules, the lead/tag join and teammate profiles. Every authenticated workspace query uses `tenantDb(businessId)`: a short Prisma transaction sets `SET LOCAL ROLE leadloop_tenant` and the parameterized transaction-local tenant ID. The request fails if the role, restrictive policies or RLS state is missing. No session-level scope or privileged fallback is used. Per-member/assigned-lead restrictions still run in the application.

- `DATABASE_URL` is the trusted server-only owner/system connection, used for authentication, membership discovery, workspace/demo bootstrap, public form/key lookup and authenticated global workers. These known exceptions intentionally bypass RLS; normal workspace CRUD uses only the restricted role. Signed integrations and provider callbacks use tenant-scoped access once their workspace has been identified.
- The migration creates a non-login, non-owner `leadloop_tenant` role without superuser or bypass privileges. The direct migration connection needs permission to create and grant this role; use the direct database URL for the migration. If the runtime owner role differs from the migration owner, the database administrator must grant it the role with SET permission. Do not grant the restricted role table ownership or any elevated role membership.
- Recommended for release: provision an independent login with a strong generated secret and **no elevated roles/ownership** using the database admin connection. The SQL shape is below (set the password securely via the database administration interface, not in source or a shell history):
  ```sql
  CREATE ROLE leadloop_request LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
  GRANT leadloop_tenant TO leadloop_request;
  ```
  Set `TENANT_DATABASE_URL` to this login's pooled connection URL for the same database. The scoped client still executes `SET LOCAL ROLE`; it rejects privileged logins and never downgrades to the system connection on error. Without this optional URL, local development uses the owner pool with explicit transaction-local role switching. The separate login reduces the risk of a compromised tenant query path but does not remove the privileged system connection from the application process.
- Before release apply the migration to an isolated **preview** database with the same roles as production, verify `/api/health/ready` and cross-tenant integration tests, then perform the coordinated rollout. RLS is not a replacement for parameterized SQL, trusted authentication or backup/restore testing. Existing application migrations are not deployed to a live database during development.

The real PostgreSQL tests intentionally omit tenant filters, attempt cross-tenant writes and join links, try reading auth credentials, verify no-context denial and exercise concurrent transactions. They also disable RLS within the disposable database to prove runtime fail-closed behavior.
