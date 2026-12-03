# LeadLoop CRM

I built LeadLoop to explore how a small business can keep contacts, leads, tasks and sales activity in one place. It is a Next.js CRM prototype with separate workspaces for owners and staff, a Kanban pipeline, reporting, invitations and public lead forms.

## Explore the CRM

[Open the public demo](https://leadloop-crm-staging.vercel.app/login) and select **Try Demo**. Each visitor receives an isolated, editable workspace with a one-hour lifetime and reset option.

The workspace experience includes compact light/dark themes, a collapsible sidebar, personal saved lead views with draggable order, inline property editing, a record preview panel, timeline, bulk assignment/archive, contacts and companies, and an overview with a pipeline funnel and monthly collected revenue.

### Personalize your workspace

- Press **Ctrl + K** (**Cmd + K** on Mac) to search pages, actions and permitted leads, contacts, companies and notes. Use the arrow keys and Enter to navigate. Results are limited to six per record type.
- Use **Customize dashboard** to drag, move, hide or restore overview widgets. Use **Customize columns** in Leads to hide, pin up to two, and resize columns. Preferences are local to the browser and scoped by workspace and user; CRM records and shared views are unchanged.
- Right-click a lead or use its actions button to preview, open, copy its title or toggle selection (when permitted).
- Press **?** for the workspace tour, **Alt + Shift + N** for a new lead, and **Alt + Shift + H** for the overview. Shortcuts do not interrupt active form editing.

### Notifications and calendar

- Open the notification bell for your upcoming, due-soon and overdue assigned follow-ups. Read/unread status is saved for your account; rescheduling, reopening or progressing into a different urgency state creates a fresh notification. The inbox shows up to 80 open follow-ups.
- Open **Calendar** for month, week or agenda views, filter follow-ups, or create, reschedule, complete and reopen them. Authorized managers can view the team calendar; staff see their own permitted tasks. Dates and scheduling use the workspace time zone.
- Browser reminders remain opt-in under Mobile. The calendar uses LeadLoop follow-ups; it does not sync with external calendars.

### Communication hub

- Search and filter email, WhatsApp, calls and meetings across accessible leads. The inbox groups imported Gmail threads and lead-channel conversations, and loads 80 matching records per page.
- Open a thread in the side panel, mark inbound messages read/unread for your own account, save and edit your drafts, log a reply, or queue a consent-checked outbound email when delivery is configured. Queued emails can be cancelled before worker claim. The composer scrolls independently and can expand.
- Gmail sync imports labeled inbound text and attachment summaries only. Linked CRM replies stay visible with the imported thread; outbound email uses the existing Notification Service as a separate message, not a native Gmail thread send. Attachment upload/download is not supported.
- The demo contains fictional conversation history and allows draft edits and manual logging, but cannot send external messages.

### Workspace preview

![LeadLoop workspace tour showing the actual CRM screens](public/portfolio/workspace-tour.gif)

[Watch the two-minute captioned demo (MP4)](public/portfolio/demo.mp4) · [Dashboard](public/portfolio/02-dashboard.jpg) · [Lead grid](public/portfolio/03-leads.jpg) · [Record preview](public/portfolio/05-record-preview.jpg) · [Dark mode](public/portfolio/10-dark-dashboard.jpg)

The walkthrough uses screenshots from the built application with the deterministic demo fixture.

### Sample dataset

| Entity          | Count |
| --------------- | ----: |
| Companies       |    50 |
| Contacts        |   200 |
| Leads           |   150 |
| Notes           |   180 |
| Follow-up tasks |   150 |
| Lead events     |   150 |
| Payments        |    20 |

Fixture seed: `74129`. Names, values, relationships, sources and stages repeat; workspace identifiers and date offsets are scoped to each fresh demo session. All contacts are fictional and use reserved example domains.

### Architecture

```mermaid
flowchart LR
  Browser["Next.js workspace · React"] --> Server["Server components + route handlers"]
  Server --> Auth["Better Auth / opaque demo session"]
  Auth --> Policy["Workspace membership + capability checks"]
  Policy --> Tenant["Tenant-scoped Prisma transactions"]
  Tenant --> DB[("Neon PostgreSQL · RLS")]
  Server --> Jobs["Automation and communication workers"]
  Jobs --> Integrations["Notification Service / providers"]
  CI["GitHub Actions: Prettier, ESLint, tests"] --> Vercel["Vercel deployment"]
  Vercel --> Server
```

## Scope

**Included:** Authentication, contacts, leads, notes, tasks, public forms, signed partner integration, configurable pipelines and custom fields, four built-in workspace roles and named custom roles, CSV import/export, event-driven automation, communication history and email queue, sales documents and payments, advanced reports, intelligence, subscriptions, audit logs and scoped developer API keys.

**Not implemented:** full body/attachment inbox synchronization, WhatsApp template campaigns, live invoice payment collection and enterprise-scale validation. External email, AI and subscription providers require configuration and acceptance testing.

## Stack

- Next.js 16.4.6, React 19.3.1, TypeScript, Tailwind 4
- Better Auth 1.7.10, Prisma 7.10.1 with `@prisma/adapter-pg`, PostgreSQL
- Radix UI Select (keyboard-accessible glass dropdowns), dnd-kit, Recharts, Zod 4, libphonenumber-js

A committed `package-lock.json` and GitHub Actions workflow provide reproducible installs. CI runs Prisma migrations against disposable PostgreSQL 17, format check, lint, typecheck, unit tests, tenant/workflow integration tests, production build, Playwright smoke tests, and HTTP health checks. **Passing CI does not prove production email delivery or live database migration status.** See [`README_UPDATES.md`](docs/README_UPDATES.md) and [`RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md).

## Local setup (WSL/Ubuntu recommended)

1. Install Node.js 22.12+ (Node 24 LTS recommended), npm, and Docker.
2. Run `docker compose up -d` to start a development-only PostgreSQL instance.
3. Copy `.env.example` to `.env` and generate a strong `BETTER_AUTH_SECRET` (e.g. `openssl rand -base64 48`).
4. `npm install`
5. `npm run db:generate`
6. `npm run db:deploy` — applies all checked-in migrations. Test on a disposable database before production.
7. `npm run dev`; open `http://localhost:3000`.
8. Sign up, get the verification link printed in the **development server log** (when Resend is not configured), verify it, sign in, and create the first workspace.
9. Optional: set `SEED_WORKSPACE_ID` to an explicitly chosen empty development workspace, then run `npm run db:seed`. This creates the same fictional fixture used by Try Demo; it refuses to seed a non-empty workspace and never creates known-password accounts.

In production, set `RESEND_API_KEY` and `EMAIL_FROM` to a verified sending domain (or implement and verify an equivalent authorized transport). **Without working outbound email, signup verification, password reset, and invitations are blocked.** Do not treat a deployment marked READY as production-ready authentication.

## Run checks

```bash
npm run db:generate
npm run db:deploy
npm run format:check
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
A temporary owner workspace is automatically populated with 50 fictional companies,
200 contacts, 150 leads, 180 notes, 150 follow-up tasks, 150 lead events and 20 payments. Each visitor gets an opaque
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

Read [`INTEGRATION.md`](docs/INTEGRATION.md) and the server-only example. The receiver exists but the external website still needs to be connected.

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

This is actual application source code, not a design mockup; verification and launch setup remain necessary. Start with [`DEPLOYMENT.md`](docs/DEPLOYMENT.md) and [`RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md).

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

| Module         | Implemented capabilities                                                                                                                                             | Release requirements                                                                                                                                                                                             |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Permissions    | Owner, admin, manager and staff capability matrix; named custom roles; staff lead scope; owner-managed membership                                                    | Verify role boundaries with real users                                                                                                                                                                           |
| CSV            | Mapped import, validation preview, duplicate-submit protection, export with formula escaping                                                                         | Test with representative files; limit 100 rows/28 KB per import and 5,000 rows per export                                                                                                                        |
| Automation     | Lead-created/stage-changed rules, conditions, assignment, tasks, notes, durable runs and retries                                                                     | Set `CRON_SECRET`; current Vercel cron runs daily at 01:00 UTC. Configure an appropriate authenticated scheduler for faster processing                                                                           |
| Communications | Email drafts, scheduled outbound email, Notification Service status polling, WhatsApp Cloud text replies and webhooks, selected-label Gmail preview import           | Configure Notification Service and `NOTIFICATION_TEMPLATE_CRM_MESSAGE`; confirm deliverability, recipient consent and opt-out behavior                                                                           |
| Revenue        | Products, quotes, invoices, conversion, partial payment ledger, printable documents and weighted forecasting                                                         | Verify currency, tax and document requirements before business use; payment records are manual, not processing payments                                                                                          |
| Intelligence   | Business-scoped CRM insights; optional AI responses using aggregate metrics                                                                                          | Optional `OPENAI_API_KEY` and `OPENAI_MODEL`; disclose AI data processing and do not enter personal information in prompts                                                                                       |
| Subscriptions  | Stripe checkout, portal and signed subscription webhooks; optional lead quotas                                                                                       | Configure `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`, register `/api/webhooks/stripe` and test in Stripe test mode first; configure `FREE_LEAD_LIMIT` and `PRO_LEAD_LIMIT` only when agreed |
| Hardening      | Workspace audit trail, shared database rate limits on sensitive operations, readiness checks, expiring/revocable hashed API keys with read-only redacted lead access | Review security, backups, retention, load and monitoring; RLS requires the restricted role and deployment readiness verification                                                                                 |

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

The tenant migration enables restrictive policies on all 28 tenant-related tables, including membership, business records, commercial modules, the lead/tag join and teammate profiles. Every authenticated workspace query uses `tenantDb(businessId)`: a short Prisma transaction sets `SET LOCAL ROLE leadloop_tenant` and the parameterized transaction-local tenant ID. The request fails if the role, restrictive policies or RLS state is missing. No session-level scope or privileged fallback is used. Per-member/assigned-lead restrictions still run in the application.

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

### Advanced communication hub (Phase 10)

- Gmail import remains owner-only and bound to one explicitly configured workspace and custom Gmail label. It imports up to 10 messages per page, checks the label on every message, matches a single active lead, and deduplicates provider IDs. Plain-text MIME bodies are bounded to 4,000 characters; HTML-only/oversized content falls back to a snippet. Attachment names, MIME type and byte size are retained (at most 20); no attachment bytes or download endpoint. Threads are filtered within the selected lead, not across customers. Older imported previews remain unchanged.
- WhatsApp templates: set `WHATSAPP_WABA_ID` to the account owning the configured phone-number ID. The server queries Meta's catalog and supports currently approved **UTILITY**, body-only positional text templates from the first 100 definitions. No bulk campaigns, media, buttons, named parameters or marketing templates. Set up provider permissions and approved templates directly with Meta. Every send verifies the approved template revision against the preview and is explicit, single-contact, rate-limited and idempotent; the owner must record explicit opt-in evidence for the current phone (in addition to contact consent). Opt-out and phone edits revoke eligibility. Verified STOP suppresses the contact even when multiple leads share the phone.
- Existing signed WhatsApp receipt handling tracks accepted/sent/delivered/read/failed outcomes; unconfirmed sends are not automatically retried. No provider credentials or live sending are required for the test suite.

### Phase 11 — Advanced sales assistant

The Intelligence page now includes a sales assistant alongside the existing record filters. It computes a transparent 0–100 opportunity-readiness score from the canonical stage, recent inbound activity, recorded deal value, open/overdue tasks and stale lead updates. The ranking covers at most the 150 most recently updated visible open leads; the screen reports the sample size. Next-best-action recommendations prioritize consent and overdue work. Closed leads have no active score or outreach draft.

The weighted pipeline estimate groups **all visible** non-archived leads by currency and applies 20% (New), 40% (Contacted) and 65% (Quote sent) to known open deal values. Won value is reported separately; lost deals are excluded. These fixed heuristics are not calibrated win probabilities, historical revenue forecasts, cash collections or a time-bounded prediction.

Per-lead conversation overview includes counts and excerpts from the latest eight recorded interactions, excluding drafts and pending/failed sends. Local follow-up drafts require an open lead and recorded consent without a do-not-contact flag. Drafts remain editable/copyable, never automatically sent or persisted.

Optional OpenAI generation uses the existing server-only `OPENAI_API_KEY` and `OPENAI_MODEL` configuration and shared five-requests-per-minute workspace rate limit. The new assistant sends only fixed stage/action labels, scores and counts, **never** conversation excerpts, contact data, titles or lead IDs. AI conversation overviews describe metadata, not the meaning or sentiment of messages. AI drafts require user review and do not initiate communications. Demo uses only local heuristics and sample data. All reads respect tenant RLS and assigned-lead/task visibility. No migration is required for this phase.

### Phase 12 — Advanced reporting & analytics

The Reports page includes a custom report builder with inclusive workspace-local date ranges (up to 366 calendar days), creation/closure date basis, source/stage/pipeline/assignee/currency filters, and grouping by source, current assignee, pipeline, month or canonical stage. Created cohorts show current outcomes of leads created within the period; closed cohorts include only currently closed leads with a closure date within the period. Reopened or archived leads are not counted as closed historical snapshots.

A single parameterized database aggregation runs under the restricted tenant role and consistent read transaction. Scope is checked before querying, staff can report only on their assigned leads, and users cannot select another workspace's pipeline/member. Reports provide totals, stage distribution, completed win rate, month-by-month current outcome counts (including zero months), group performance and per-currency open/weighted/won values. The funnel is a **current-stage distribution**, not a reconstructed historical transition funnel. Team metrics use current lead assignment rather than historical closing salesperson. The weighted estimate uses the same 20% / 40% / 65% canonical stage weights as the sales assistant; it has no predicted closing date and is not recognized revenue or cash collected. Values with no recorded amount are reported explicitly.

The CSV download re-runs the same validated filters under the requesting user's scope, requires the existing `importExport` capability and a regular account, and exports only aggregate rows with spreadsheet-formula protection. Counts appear once per group; currency rows contain amounts in integer minor units without duplicating counts. Reports are calculated on demand; there is no persisted report-definition or scheduled-report delivery feature in this phase. Demo supports report generation on fictional data but blocks export. Existing all-time reports retain source and team performance, lost reasons, pipeline age and sales-cycle metrics with consistent currency-separated monetary values. No database migration is required.

### Phase 13 — Integration marketplace & signed webhooks

Workspace owners can open **Integrations** to configure a custom HTTPS receiver, Zapier Catch Hook or Make Custom webhook. These are generic webhook recipes, not published marketplace apps. Setup documentation: [Zapier](https://help.zapier.com/hc/en-us/articles/8496288690317-Trigger-Zap-workflows-from-webhooks) and [Make](https://help.make.com/webhooks). The existing one-time, hashed read-only developer API keys can also be managed on this page.

Before using webhooks, set a stable server-only `WEBHOOK_ENCRYPTION_KEY` generated with `openssl rand -base64 32`. Destination URLs (including token-bearing paths and queries) and HMAC signing secrets are encrypted with AES-256-GCM and endpoint/tenant-bound authenticated data. The signing secret is returned once. The endpoint starts paused and requires a successful synthetic test before enabling live events. Owners can pause, remove (erase ciphertext), retry failed deliveries, or manually process due jobs. Pausing cancels queued jobs, but cannot retract an already in-flight HTTPS request. Demo has fictional logs and blocks all external requests.

Lead creation, canonical stage/custom pipeline changes, and archival enqueue events in the **same database transaction** via an invoker-rights trigger, regardless of whether the lead was created by the UI, CSV import or API. Payload fields are limited to IDs and stage metadata, not contact names, phone numbers, emails, lead titles or messages. Each POST uses:

- JSON body `{id,event,version:1,occurredAt,data}`
- `X-LeadLoop-Delivery` (stable delivery ID, deduplicate retries), `X-LeadLoop-Event`, `X-LeadLoop-Timestamp` (Unix seconds)
- `X-LeadLoop-Signature: sha256=<hex HMAC-SHA256(secret, timestamp + "." + rawBody)>`. Verify the raw body and timestamp freshness before processing wherever supported.

Only public HTTPS domains with global IPv4 DNS answers on port 443 are supported. IP literals, local/private/reserved addresses, unsafe mixed DNS answers, credentials, fragments, and redirects are rejected. The vetted IPv4 address is pinned to the TLS connection while retaining hostname certificate verification. No response body or destination token appears in logs. HTTP 2xx means receiver acceptance, not completion of the downstream workflow. Delivery is at least once, unordered, and bounded to three attempts on transient errors with a seven-day queue lifetime. Failed deliveries can be explicitly retried within the lifetime. The daily protected Vercel cron at 02:00 UTC processes up to twelve due deliveries per invocation; manual processing handles up to six. Completed delivery logs are pruned after 30 days by the configured worker. Real-time high-volume delivery would require a more frequent scheduler or dedicated worker.

Migration `20261129140000_integration_marketplace` adds the endpoint/outbox tables with restrictive tenant RLS and composite workspace foreign keys; release provisioning and readiness guards include the new tables and trigger. Real provider connectivity requires owner-supplied receiving URLs, an encryption key and `CRON_SECRET` for automatic processing. No native OAuth or vendor-specific connector publication is included.

### Enterprise monitoring and performance (Phase 14)

Workspace owners can open **Monitoring** to inspect hourly or daily request totals, average handler latency, approximate histogram P95, 4xx/5xx counts, database probe latency, background queue backlogs and coarse scheduler heartbeats. 52 selected authenticated API methods across 30 routes record tenant-isolated hourly aggregates after the response, without URLs containing IDs, query strings, payloads or user identities. Public/unscoped requests, demo traffic and monitoring itself are excluded; demo workspaces use fictional figures. Metrics are best-effort, measure handler time rather than end-to-end browser/network latency, and expire after 30 days through the automation scheduler. The dashboard caches aggregates per workspace and time range for 15 seconds per instance, checks owner access before cache lookup, and supports rate-limited refresh. Scheduler completion does not imply that every individual delivery succeeded; the scheduler requires its existing production configuration. No centralized alerts, distributed tracing or uptime SLA are provided by these aggregates.

Server-rendered identity/membership reads are memoized only within the React request; unfiltered lead-list requests skip unnecessary configuration queries, and stable ordering plus partial indexes support active-lead lists, closed-date reports and open-task queries. On large installations, build the five partial indexes concurrently ahead of the transactional migration to avoid prolonged write blocking. Benchmark production-like data before claiming latency improvements.

### Phase 15 — Installable PWA & mobile experience

LeadLoop now has a standalone web app manifest, home screen icons (including Apple touch and maskable icons), task/new lead manifest shortcuts, a mobile bottom bar, accessible workspace drawer, safe-area spacing, and a **Mobile app** page for installation and device settings. Use HTTPS in production (localhost is supported for testing). Installation availability varies by browser; iOS uses Safari's Add to Home Screen.

The production service worker precaches only four explicit public assets: the reconnect screen and three icons. Navigations use network-first/no-store; failed navigations display the offline screen. Authenticated pages, CRM API responses, RSC data, and mutations are never written to its cache. An already open screen can remain visible in browser memory when disconnected. This is **not** offline CRM editing, data synchronization, or full offline read access.

Optional Web Push sends generic, opt-in daily follow-up reminders when a user has a visible open assigned task whose due time has passed. Configure `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT` (administrator contact mailto or public HTTPS contact URL), `PUSH_SUBSCRIPTION_KEY` (32-byte base64 encryption key), and the existing `CRON_SECRET`. Generate the VAPID pair with `npx web-push generate-vapid-keys` and the independent encryption key with `openssl rand -base64 32`. Never put private keys into a client bundle. Preserve keys across deploys; rotating them requires devices to re-enroll. The daily automation worker processes at most 20 due device checks per run, claims each atomically, retries transient failures on a later daily check and removes expired/410 subscriptions. Scale scheduling and throughput before large rollouts. Delivery is best-effort, not a precise reminder alarm: browser/OS support, permissions, scheduler timing, and network availability affect delivery.

Push registrations are encrypted at rest, use only explicitly supported HTTPS push-provider endpoints with vetted public IPv4 pinned to TLS, are bound to a verified login session and workspace membership, and removed on session or membership deletion. Expired sessions are pruned by the worker, and a previously queued generic notification may still arrive briefly after logout (15-minute push TTL). No lead names, phone numbers, or workspace details appear in notifications. Demo push is disabled. The system-only `PushDevice` table is denied to the tenant login; readiness checks enforce this. Actual push delivery requires configured production keys and an opted-in supported device; do not claim Apple/Android native installation or real provider delivery from local mocked tests.

### Phase 19 — Visual workflow automation builder

Open **Automations** to create a linear event-triggered workflow using up to six ordered actions. Start from a template or duplicate a rule, configure lead creation/stage-change triggers, AND/OR conditions (stage, source, currency-aware value, assignment), and a delay before the entire sequence. Drag the action cards or use their arrow buttons. Actions support follow-up tasks, explicit/least-loaded assignment, notes, existing tags and internal email drafts. Email drafts are never sent automatically. New rules start disabled in the editor.

Test a definition against one of the latest 200 accessible leads without creating CRM records or jobs. Conditions are evaluated at event time; enrolled runs use the original action snapshot. Each run's actions and completion state commit in one database transaction, so a failed step cannot leave earlier actions committed. Execution history shows 40 runs per page, with workflow/state filters, scheduled time, attempts, prior action snapshots and errors. Disabling a workflow cancels pending runs; already executing jobs may finish. Failed runs can be requeued using the original snapshot, or pending runs cancelled. The existing protected scheduler processes due work at its configured cadence; manual processing is available to authorized users. Demo allows read-only simulation and fictional history but cannot save rules or execute jobs.

The additive migration `20261203140000_visual_workflow_builder` adds rule revision/name snapshot fields without replacing existing rules or jobs. Legacy single-action workflow definitions remain supported.

### Workspace scroll and interaction polish

All native scrollbars use a light/dark theme palette, including nested panels, form textareas, the page viewport, and Radix dropdowns. Scrollable tables and the pipeline expose horizontal navigation arrows only when needed and retain standard mouse, touch and keyboard scrolling. Long table headers and pipeline stage headers remain visible within their bounded scroll areas; the board shows the value of loaded cards separately per currency, with an unclipped drag preview. Focus indicators, disabled controls, reduced motion, forced colors and print layouts are preserved. Browser/OS overlay scrollbar behavior (particularly on iOS) can still take precedence over CSS styling.
