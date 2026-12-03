import type { Prisma, Lead } from "@/generated/prisma/client";
import { prisma as systemDb } from "@/lib/prisma";
import { tenantDb } from "@/lib/tenant-db";
import { ApiError } from "@/lib/http";
import {
  actionSchema,
  evaluateConditions,
  ruleSchema,
  stepLabels,
  workflowSteps,
  type WorkflowLead,
  type WorkflowStep,
} from "@/lib/automation-definition";
export { ruleSchema } from "@/lib/automation-definition";

export async function enqueueAutomations(
  tx: Prisma.TransactionClient,
  lead: WorkflowLead,
  eventId: string,
  trigger: "CREATED" | "STAGE_CHANGED",
) {
  const rules = await tx.automationRule.findMany({
    where: { businessId: lead.businessId, trigger, enabled: true },
    orderBy: { id: "asc" },
    take: 50,
  });
  const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT CURRENT_TIMESTAMP AS now`;
  for (const row of rules) {
    const parsed = ruleSchema.safeParse(row);
    if (!parsed.success || !evaluateConditions(parsed.data.condition, lead).matched) continue;
    const rule = parsed.data;
    // Snapshot actions and revision at the triggering event. Editing a rule cannot
    // silently alter already queued jobs; duplicated events cannot enqueue twice.
    await tx.automationRun.createMany({
      data: {
        businessId: lead.businessId,
        ruleId: row.id,
        leadId: lead.id,
        eventId,
        action: rule.action,
        ruleName: rule.name,
        ruleRevision: row.updatedAt,
        runAt: new Date(now.getTime() + rule.delayMinutes * 60000),
      },
      skipDuplicates: true,
    });
  }
}

async function applyStep(
  tx: Prisma.TransactionClient,
  lead: Lead,
  ownerId: string,
  assigneeId: string | null,
  action: WorkflowStep,
  now: Date,
): Promise<string | null> {
  const businessId = lead.businessId;
  async function validAssignee(id: string | null) {
    return (
      id &&
      (await tx.membership.findUnique({
        where: { businessId_userId: { businessId, userId: id } },
        select: { userId: true },
      }))
    );
  }
  if (action.type === "TASK") {
    const assignee = await validAssignee(assigneeId);
    await tx.leadTask.create({
      data: {
        businessId,
        leadId: lead.id,
        assignedToId: assignee ? assignee.userId : ownerId,
        title: action.title,
        type: action.taskType ?? "CALL",
        dueAt: new Date(now.getTime() + action.dueHours * 3600000),
      },
    });
  } else if (action.type === "NOTE") {
    await tx.note.create({
      data: { businessId, leadId: lead.id, authorId: ownerId, body: action.body, type: "NOTE" },
    });
  } else if (action.type === "ADD_TAG") {
    const tag = await tx.tag.findFirst({
      where: { id: action.tagId, businessId },
      select: { id: true },
    });
    if (!tag) throw new ApiError(400, "INVALID_TAG", "Workflow tag no longer exists");
    await tx.leadTag.createMany({ data: { leadId: lead.id, tagId: tag.id }, skipDuplicates: true });
  } else if (action.type === "EMAIL_DRAFT") {
    const assignee = await validAssignee(assigneeId);
    await tx.communication.create({
      data: {
        businessId,
        leadId: lead.id,
        actorId: assignee ? assignee.userId : ownerId,
        channel: "EMAIL",
        direction: "OUTBOUND",
        status: "DRAFT",
        subject: action.subject,
        body: action.body,
      },
    });
  } else {
    let userId = action.type === "ASSIGN" ? action.userId : "";
    if (action.type === "ROUND_ROBIN") {
      // The caller holds the business lock for the entire sequence. Assignment
      // decisions in concurrent workflows therefore observe committed workloads.
      const candidates = await tx.membership.findMany({
        where: { businessId, role: { in: ["STAFF", "MANAGER"] } },
        orderBy: { userId: "asc" },
      });
      const counts = await tx.lead.groupBy({
        by: ["assignedToId"],
        where: { businessId, deletedAt: null, stage: { notIn: ["WON", "LOST"] } },
        _count: { _all: true },
      });
      const byUser = new Map(counts.map((x) => [x.assignedToId, x._count._all]));
      userId =
        candidates.sort((a, b) => (byUser.get(a.userId) ?? 0) - (byUser.get(b.userId) ?? 0))[0]
          ?.userId ?? ownerId;
    }
    if (!(await validAssignee(userId)))
      throw new ApiError(400, "INVALID_ASSIGNEE", "Workflow assignee is no longer a member");
    await tx.lead.update({ where: { id: lead.id, businessId }, data: { assignedToId: userId } });
    return userId;
  }
  return assigneeId;
}

export async function processAutomationJobs(businessId?: string, limit = 20) {
  const prisma = businessId ? tenantDb(businessId) : systemDb;
  let completed = 0,
    failed = 0,
    cancelled = 0;
  for (let i = 0; i < limit; i++) {
    let claimed: { id: string; attempts: number } | undefined;
    let stepDescription = "Workflow configuration";
    try {
      const didWork = await prisma.$transaction(async (tx) => {
        const rows = businessId
          ? await tx.$queryRaw<
              { id: string; attempts: number }[]
            >`SELECT id, attempts FROM "AutomationRun" WHERE state='PENDING' AND "runAt"<=NOW() AND "businessId"=${businessId} ORDER BY "runAt",id LIMIT 1 FOR UPDATE SKIP LOCKED`
          : await tx.$queryRaw<
              { id: string; attempts: number }[]
            >`SELECT id, attempts FROM "AutomationRun" WHERE state='PENDING' AND "runAt"<=NOW() AND "businessId" NOT LIKE 'demo-business-%' ORDER BY "runAt",id LIMIT 1 FOR UPDATE SKIP LOCKED`;
        claimed = rows[0];
        if (!claimed) return null;
        const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT CURRENT_TIMESTAMP AS now`;
        const job = await tx.automationRun.findUniqueOrThrow({
          where: { id: claimed.id },
          include: { rule: true },
        });
        const finishCancelled = async () => {
          await tx.automationRun.update({
            where: { id: job.id },
            data: { state: "CANCELLED", completedAt: now, error: null },
          });
          return "CANCELLED" as const;
        };
        if (!job.rule.enabled) return finishCancelled();
        const steps = workflowSteps(actionSchema.parse(job.action));
        // Acquire the optional business lock BEFORE the lead lock. Serializes
        // least-loaded assignment and avoids inconsistent actions on one lead.
        if (steps.some((s) => s.type === "ROUND_ROBIN"))
          await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${job.businessId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Lead" WHERE id=${job.leadId} AND "businessId"=${job.businessId} FOR UPDATE`;
        const lead = await tx.lead.findFirst({
          where: { id: job.leadId, businessId: job.businessId, deletedAt: null },
        });
        if (!lead) return finishCancelled();
        const owner = await tx.membership.findFirst({
          where: { businessId: job.businessId, role: "OWNER" },
          orderBy: { createdAt: "asc" },
          select: { userId: true },
        });
        if (!owner) throw new ApiError(400, "NO_OWNER", "Workspace has no owner");
        let assignedToId = lead.assignedToId;
        // Every step and the final run state commit in one transaction. Any
        // failed step rolls back ALL prior writes before retrying the snapshot.
        for (const [index, step] of steps.entries()) {
          stepDescription = "Step " + (index + 1) + " · " + stepLabels[step.type];
          assignedToId = await applyStep(tx, lead, owner.userId, assignedToId, step, now);
        }
        await tx.leadEvent.create({
          data: {
            businessId: job.businessId,
            leadId: lead.id,
            actorId: owner.userId,
            action: "AUTOMATION",
            toValue: job.ruleName ?? job.rule.name,
          },
        });
        await tx.automationRun.update({
          where: { id: job.id },
          data: { state: "DONE", attempts: { increment: 1 }, completedAt: now, error: null },
        });
        return "DONE" as const;
      });
      if (!didWork) break;
      if (didWork === "DONE") completed++;
      else cancelled++;
    } catch {
      if (!claimed) throw new Error("Could not claim automation job");
      const job = claimed as { id: string; attempts: number };
      const attempts = job.attempts + 1;
      const result = await prisma.$transaction(async (tx) => {
        const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT CURRENT_TIMESTAMP AS now`;
        return tx.automationRun.updateMany({
          where: { id: job.id, state: "PENDING", attempts: job.attempts },
          data: {
            attempts,
            state: attempts >= 3 ? "FAILED" : "PENDING",
            error: stepDescription + " failed; check workflow configuration",
            runAt: new Date(now.getTime() + attempts * 60000),
            completedAt: attempts >= 3 ? now : null,
          },
        });
      });
      if (result.count) failed++;
    }
  }
  return { completed, failed, cancelled };
}
