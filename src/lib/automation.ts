import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma as systemDb } from "@/lib/prisma";
import { tenantDb } from "@/lib/tenant-db";
import { stages, sources } from "@/lib/validation";
import { ApiError } from "@/lib/http";
export const ruleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  trigger: z.enum(["CREATED", "STAGE_CHANGED"]),
  condition: z.object({
    stage: z.enum(stages).optional(),
    source: z.enum(sources).optional(),
    minValueMinor: z.number().int().nonnegative().optional(),
  }),
  action: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("TASK"),
      title: z.string().trim().min(2).max(180),
      dueHours: z.number().int().min(1).max(720),
    }),
    z.object({ type: z.literal("ASSIGN"), userId: z.string().min(1).max(100) }),
    z.object({ type: z.literal("ROUND_ROBIN") }),
    z.object({ type: z.literal("NOTE"), body: z.string().trim().min(1).max(1000) }),
  ]),
  delayMinutes: z.number().int().min(0).max(43200).default(0),
  enabled: z.boolean().default(true),
});
type EventLead = {
  id: string;
  businessId: string;
  stage: string;
  source: string;
  valueMinor: number | null;
};
export async function enqueueAutomations(
  tx: Prisma.TransactionClient,
  lead: EventLead,
  eventId: string,
  trigger: "CREATED" | "STAGE_CHANGED",
) {
  const rules = await tx.automationRule.findMany({
    where: { businessId: lead.businessId, trigger, enabled: true },
    take: 50,
  });
  const now = Date.now();
  for (const row of rules) {
    const parsed = ruleSchema.safeParse(row);
    if (!parsed.success) continue;
    const rule = parsed.data,
      c = rule.condition;
    if (
      (c.stage && c.stage !== lead.stage) ||
      (c.source && c.source !== lead.source) ||
      (c.minValueMinor !== undefined && (lead.valueMinor ?? 0) < c.minValueMinor)
    )
      continue;
    await tx.automationRun.create({
      data: {
        businessId: lead.businessId,
        ruleId: row.id,
        leadId: lead.id,
        eventId,
        action: rule.action,
        runAt: new Date(now + rule.delayMinutes * 60000),
      },
    });
  }
}
export async function processAutomationJobs(businessId?: string, limit = 20) {
  const prisma = businessId ? tenantDb(businessId) : systemDb;
  let completed = 0,
    failed = 0;
  for (let i = 0; i < limit; i++) {
    let claimed: { id: string; attempts: number } | undefined;
    try {
      const didWork = await prisma.$transaction(async (tx) => {
        const rows = businessId
          ? await tx.$queryRaw<
              { id: string; attempts: number }[]
            >`SELECT id, attempts FROM "AutomationRun" WHERE state='PENDING' AND "runAt"<=NOW() AND "businessId"=${businessId} ORDER BY "runAt" LIMIT 1 FOR UPDATE SKIP LOCKED`
          : await tx.$queryRaw<
              { id: string; attempts: number }[]
            >`SELECT id, attempts FROM "AutomationRun" WHERE state='PENDING' AND "runAt"<=NOW() ORDER BY "runAt" LIMIT 1 FOR UPDATE SKIP LOCKED`;
        claimed = rows[0];
        if (!claimed) return false;
        const job = await tx.automationRun.findUniqueOrThrow({
          where: { id: claimed.id },
          include: { rule: true },
        });
        const lead = await tx.lead.findFirst({
          where: { id: job.leadId, businessId: job.businessId, deletedAt: null },
        });
        if (!lead || !job.rule.enabled) {
          await tx.automationRun.update({
            where: { id: job.id },
            data: { state: "CANCELLED", completedAt: new Date() },
          });
          return true;
        }
        const action = ruleSchema.shape.action.parse(job.action);
        const owner = await tx.membership.findFirst({
          where: { businessId: job.businessId, role: "OWNER" },
          orderBy: { createdAt: "asc" },
        });
        if (!owner) throw new ApiError(400, "NO_OWNER", "Workspace has no owner");
        if (action.type === "TASK") {
          const assignee =
            lead.assignedToId &&
            (await tx.membership.findUnique({
              where: {
                businessId_userId: { businessId: job.businessId, userId: lead.assignedToId },
              },
            }));
          await tx.leadTask.create({
            data: {
              businessId: job.businessId,
              leadId: lead.id,
              assignedToId: assignee ? assignee.userId : owner.userId,
              title: action.title,
              dueAt: new Date(Date.now() + action.dueHours * 3600000),
            },
          });
        } else if (action.type === "NOTE") {
          await tx.note.create({
            data: {
              businessId: job.businessId,
              leadId: lead.id,
              authorId: owner.userId,
              body: action.body,
              type: "NOTE",
            },
          });
        } else {
          let userId = action.type === "ASSIGN" ? action.userId : "";
          if (action.type === "ROUND_ROBIN") {
            // Serialize assignment decisions for one business so concurrent jobs don't pick the same next rep.
            await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${job.businessId} FOR UPDATE`;
            const candidates = await tx.membership.findMany({
              where: { businessId: job.businessId, role: { in: ["STAFF", "MANAGER"] } },
              orderBy: { userId: "asc" },
            });
            const counts = await tx.lead.groupBy({
              by: ["assignedToId"],
              where: {
                businessId: job.businessId,
                deletedAt: null,
                stage: { notIn: ["WON", "LOST"] },
              },
              _count: { _all: true },
            });
            userId =
              candidates.sort(
                (a, b) =>
                  (counts.find((x) => x.assignedToId === a.userId)?._count._all ?? 0) -
                  (counts.find((x) => x.assignedToId === b.userId)?._count._all ?? 0),
              )[0]?.userId ?? owner.userId;
          }
          if (
            !(await tx.membership.findUnique({
              where: { businessId_userId: { businessId: job.businessId, userId } },
            }))
          )
            throw new ApiError(
              400,
              "INVALID_ASSIGNEE",
              "Automation assignee is no longer a member",
            );
          await tx.lead.update({
            where: { id: lead.id, businessId: job.businessId },
            data: { assignedToId: userId },
          });
        }
        await tx.leadEvent.create({
          data: {
            businessId: job.businessId,
            leadId: lead.id,
            actorId: owner.userId,
            action: "AUTOMATION",
            toValue: job.rule.name,
          },
        });
        await tx.automationRun.update({
          where: { id: job.id },
          data: { state: "DONE", attempts: { increment: 1 }, completedAt: new Date(), error: null },
        });
        return true;
      });
      if (!didWork) break;
      completed++;
    } catch {
      if (!claimed) throw new Error("Could not claim automation job");
      const job = claimed as { id: string; attempts: number };
      const attempts = job.attempts + 1;
      await prisma.automationRun.updateMany({
        where: { id: job.id, state: "PENDING", attempts: job.attempts },
        data: {
          attempts,
          state: attempts >= 3 ? "FAILED" : "PENDING",
          error: "Action failed; check rule and workspace configuration",
          runAt: new Date(Date.now() + attempts * 60000),
        },
      });
      failed++;
    }
  }
  return { completed, failed };
}
