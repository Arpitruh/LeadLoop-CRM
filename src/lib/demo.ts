import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http";
import { workflowTemplates } from "./automation-definition";
import { seedWorkspaceRecords } from "./seed-workspace";

export const DEMO_COOKIE = "ll_demo";
export const DEMO_TTL = 60 * 60;
const USER_PREFIX = "demo-user-";
const BUSINESS_PREFIX = "demo-business-";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export const isDemoUser = (id: string) =>
  id.startsWith(USER_PREFIX) || id.startsWith("demo-teammate-");
export const demoBusinessId = (userId: string) =>
  BUSINESS_PREFIX + userId.slice(USER_PREFIX.length);
export function requireRegularUser(user: { id: string }) {
  if (isDemoUser(user.id))
    throw new ApiError(
      403,
      "DEMO_RESTRICTED",
      "This action is unavailable in the demo. Create your own account to continue.",
    );
}
export async function getDemoUser(token?: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return prisma.user.findFirst({
    where: {
      id: USER_PREFIX + digest(token),
      createdAt: { gt: new Date(Date.now() - DEMO_TTL * 1000) },
      memberships: { some: { businessId: BUSINESS_PREFIX + digest(token), role: "OWNER" } },
    },
  });
}

// Revoke the opaque token immediately; cleanup is scoped to its disposable workspace.
export async function endDemo(token?: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
  const hash = digest(token);
  await prisma.$transaction([
    prisma.user.updateMany({ where: { id: USER_PREFIX + hash }, data: { createdAt: new Date(0) } }),
    prisma.business.updateMany({
      where: { id: BUSINESS_PREFIX + hash },
      data: { createdAt: new Date(0) },
    }),
  ]);
}

/** An opaque, unguessable cookie grants access to a single disposable workspace.
 * No Better Auth account/password exists for these synthetic users. */
export async function createDemo() {
  const token = randomBytes(32).toString("hex");
  const hash = digest(token),
    userId = USER_PREFIX + hash,
    businessId = BUSINESS_PREFIX + hash;
  const now = new Date(),
    cutoff = new Date(now.getTime() - DEMO_TTL * 1000);
  await prisma.$transaction(
    async (tx) => {
      // Serialise allocation and cleanup across server instances, and cap storage.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(724831)::text AS locked`;
      const stale = await tx.business.findMany({
        where: { id: { startsWith: BUSINESS_PREFIX }, createdAt: { lt: cutoff } },
        select: { id: true },
        take: 20,
      });
      for (const { id } of stale) {
        await tx.lead.deleteMany({ where: { businessId: id } });
        await tx.contact.deleteMany({ where: { businessId: id } });
        await tx.business.delete({ where: { id } });
        await tx.user.deleteMany({
          where: {
            OR: [
              { id: USER_PREFIX + id.slice(BUSINESS_PREFIX.length) },
              { id: { startsWith: `demo-teammate-${id.slice(BUSINESS_PREFIX.length)}-` } },
            ],
            email: { endsWith: "@demo.leadloop.example" },
          },
        });
      }
      if ((await tx.business.count({ where: { id: { startsWith: BUSINESS_PREFIX } } })) >= 80) {
        throw new ApiError(503, "DEMO_BUSY", "The demo is busy. Please try again shortly.");
      }
      await tx.user.create({
        data: {
          id: userId,
          name: "Demo Owner",
          email: `visitor-${hash}@demo.leadloop.example`,
          emailVerified: true,
        },
      });
      await tx.business.create({
        data: { id: businessId, name: "Studio North · Demo", slug: `demo-${hash}` },
      });
      await tx.membership.create({ data: { userId, businessId, role: "OWNER" } });
      const team = ["Riya Kapoor", "Dev Mehta", "Naina Bose"];
      await tx.user.createMany({
        data: team.map((name, i) => ({
          id: `demo-teammate-${hash}-${i}`,
          name,
          email: `teammate-${hash}-${i}@demo.leadloop.example`,
          emailVerified: true,
        })),
      });
      await tx.membership.createMany({
        data: team.map((_, i) => ({
          userId: `demo-teammate-${hash}-${i}`,
          businessId,
          role: i === 0 ? "MANAGER" : "STAFF",
        })),
      });
      const priority = await tx.customField.create({
        data: {
          businessId,
          entity: "LEAD",
          label: "Priority",
          type: "SELECT",
          options: ["High", "Normal", "Low"],
        },
      });
      const segment = await tx.customField.create({
        data: { businessId, entity: "CONTACT", label: "Client segment", type: "TEXT" },
      });
      const partnership = await tx.pipeline.create({
        data: {
          businessId,
          name: "Partnerships",
          stages: [
            { id: "discovery", label: "Discovery", status: "NEW", color: "sky" },
            { id: "discussion", label: "Discussion", status: "CONTACTED", color: "violet" },
            { id: "proposal", label: "Proposal", status: "QUOTE_SENT", color: "amber" },
            { id: "signed", label: "Signed", status: "WON", color: "emerald" },
            { id: "declined", label: "Declined", status: "LOST", color: "rose" },
          ],
        },
      });
      await seedWorkspaceRecords(tx, businessId, userId, now, {
        priority: priority.id,
        segment: segment.id,
        pipeline: partnership.id,
      });
      await tx.savedView.createMany({
        data: [
          { businessId, userId, name: "New opportunities", filters: { stage: "NEW" }, position: 0 },
          { businessId, userId, name: "Closed won", filters: { stage: "WON" }, position: 1 },
        ],
      });
      await tx.communication.createMany({
        data: [
          {
            businessId,
            actorId: userId,
            leadId: `${businessId}-lead-0`,
            channel: "EMAIL",
            direction: "OUTBOUND",
            subject: "Project discovery",
            body: "Sample message: shared a discovery agenda and proposed next steps.",
            status: "LOGGED",
          },
          {
            businessId,
            actorId: userId,
            leadId: `${businessId}-lead-2`,
            channel: "CALL",
            direction: "INBOUND",
            body: "Sample interaction: customer asked about delivery timelines.",
            status: "LOGGED",
          },
          {
            businessId,
            actorId: userId,
            leadId: `${businessId}-lead-4`,
            channel: "EMAIL",
            direction: "OUTBOUND",
            subject: "Follow-up draft",
            body: "Sample draft: confirm requirements before preparing the proposal.",
            status: "DRAFT",
          },
          {
            businessId,
            actorId: userId,
            leadId: `${businessId}-lead-0`,
            channel: "EMAIL",
            direction: "INBOUND",
            subject: "Project brief · sample",
            body: "Thanks for the discovery call. Here is the sample project brief and our timeline.",
            status: "RECEIVED",
            provider: "GMAIL",
            providerMessageId: "demo-email-1",
            providerThreadId: "demo-gmail-thread",
            providerTimestamp: new Date(now.getTime() - 3600000),
            providerMetadata: {
              kind: "gmail",
              bodySource: "plain_text",
              attachments: [
                { name: "sample-project-brief.pdf", mimeType: "application/pdf", size: 24576 },
              ],
            },
          },
          {
            businessId,
            actorId: userId,
            leadId: `${businessId}-lead-0`,
            channel: "EMAIL",
            direction: "INBOUND",
            subject: "Re: Project brief · sample",
            body: "Sample follow-up: please confirm the preferred delivery milestone.",
            status: "RECEIVED",
            provider: "GMAIL",
            providerMessageId: "demo-email-2",
            providerThreadId: "demo-gmail-thread",
            providerTimestamp: new Date(now.getTime() - 1800000),
            providerMetadata: { kind: "gmail", bodySource: "plain_text", attachments: [] },
          },
          {
            businessId,
            actorId: userId,
            leadId: `${businessId}-lead-2`,
            channel: "WHATSAPP",
            direction: "OUTBOUND",
            body: "Sample template: Your discovery appointment is confirmed.",
            status: "DELIVERED",
            provider: "WHATSAPP_CLOUD",
            providerMessageId: "demo-template-1",
            providerStatusAt: now,
            providerMetadata: {
              kind: "whatsapp_template",
              name: "appointment_confirmation",
              language: "en_US",
            },
          },
        ],
      });
      await tx.communication.createMany({
        data: Array.from({ length: 18 }, (_, i) => ({
          businessId,
          actorId: userId,
          leadId: `${businessId}-lead-${i + 8}`,
          channel: (["EMAIL", "WHATSAPP", "CALL", "MEETING"] as const)[i % 4],
          direction: i % 3 === 0 ? "INBOUND" : "OUTBOUND",
          subject: [
            "Proposal review",
            "Confirm appointment",
            "Customer check-in",
            "Discovery meeting",
          ][i % 4],
          body: [
            "Sample inquiry: can we arrange time to discuss the proposal?",
            "Sample follow-up: reviewed the next steps and agreed to reconnect.",
            "Sample conversation: customer confirmed their preferred schedule.",
            "Sample update: discussed priorities and confirmed the next milestone.",
          ][i % 4],
          status: i % 7 === 1 && i % 3 !== 0 ? "DRAFT" : "LOGGED",
          createdAt: new Date(now.getTime() - (i + 2) * 86400000),
        })),
      });
      const metricHour = (offset: number) =>
        new Date(Math.floor(now.getTime() / 3600000) * 3600000 - offset * 3600000);
      await tx.apiMetricHour.createMany({
        data: [
          {
            businessId,
            hour: metricHour(1),
            route: "/api/v1/leads",
            method: "GET",
            requests: 18,
            clientErrors: 2,
            serverErrors: 0,
            totalMs: 1850n,
            maxMs: 350,
            le100: 12,
            le250: 5,
            le500: 1,
          },
          {
            businessId,
            hour: metricHour(2),
            route: "/api/v1/reports/custom",
            method: "POST",
            requests: 12,
            serverErrors: 1,
            totalMs: 4200n,
            maxMs: 1800,
            le100: 2,
            le250: 4,
            le500: 4,
            le1000: 1,
            le2500: 1,
            lastServerErrorAt: metricHour(2),
          },
          {
            businessId,
            hour: metricHour(3),
            route: "/api/v1/communications",
            method: "GET",
            requests: 8,
            totalMs: 900n,
            maxMs: 320,
            le100: 5,
            le250: 2,
            le500: 1,
          },
          {
            businessId,
            hour: metricHour(4),
            route: "/api/v1/tasks",
            method: "GET",
            requests: 22,
            clientErrors: 1,
            totalMs: 1750n,
            maxMs: 310,
            le100: 18,
            le250: 3,
            le500: 1,
          },
        ],
      });
      const demoEndpoint = await tx.webhookEndpoint.create({
        data: {
          businessId,
          name: "Zapier · sample connection",
          host: "hooks.example.test",
          urlCipher: "sample-disabled",
          secretCipher: "sample-disabled",
          events: ["lead.created", "lead.stage_changed"],
          enabled: false,
          verifiedAt: now,
        },
      });
      await tx.webhookDelivery.createMany({
        data: [
          {
            businessId,
            endpointId: demoEndpoint.id,
            event: "webhook.test",
            payload: { sample: true },
            status: "DELIVERED",
            attempts: 1,
            lastHttpStatus: 200,
            completedAt: now,
            createdAt: now,
            nextAttemptAt: now,
          },
          {
            businessId,
            endpointId: demoEndpoint.id,
            event: "lead.created",
            payload: { sample: true },
            status: "FAILED",
            attempts: 3,
            lastHttpStatus: 503,
            lastError: "Sample receiver unavailable",
            completedAt: now,
            createdAt: now,
            nextAttemptAt: now,
          },
        ],
      });
      const rule = await tx.automationRule.create({
        data: {
          businessId,
          name: "New lead follow-up (sample)",
          trigger: "CREATED",
          condition: {},
          action: { type: "TASK", title: "Schedule discovery call", dueHours: 24 },
          enabled: false,
        },
      });
      await tx.automationRun.create({
        data: {
          businessId,
          ruleId: rule.id,
          leadId: `${businessId}-lead-0`,
          eventId: "demo-" + hash,
          action: { type: "TASK", title: "Schedule discovery call", dueHours: 24 },
          state: "DONE",
          attempts: 1,
          runAt: now,
          completedAt: now,
        },
      });
      // Sample history illustrates outcomes only; demo jobs never execute.
      for (const [index, template] of workflowTemplates.slice(1).entries()) {
        const sample = await tx.automationRule.create({
          data: { businessId, ...template.rule, name: template.rule.name + " (sample)" },
        });
        const states =
          index === 0 ? (["DONE", "FAILED"] as const) : (["CANCELLED", "PENDING"] as const);
        for (const [j, state] of states.entries()) {
          await tx.automationRun.create({
            data: {
              businessId,
              ruleId: sample.id,
              ruleName: sample.name,
              ruleRevision: sample.updatedAt,
              leadId: `${businessId}-lead-${index * 2 + j + 1}`,
              eventId: `demo-workflow-${hash}-${index}-${j}`,
              action: template.rule.action,
              state,
              attempts: state === "FAILED" ? 3 : state === "DONE" ? 1 : 0,
              runAt: state === "PENDING" ? new Date(now.getTime() + 86400000) : now,
              completedAt: state === "PENDING" ? null : now,
              error: state === "FAILED" ? "Step 2: Sample draft could not be saved." : null,
            },
          });
        }
      }
      await tx.workspaceAudit.create({
        data: {
          businessId,
          actorId: userId,
          action: "DEMO_INITIALIZED",
          target: "Sample workspace",
        },
      });
    },
    { timeout: 30000 },
  );
  return token;
}
