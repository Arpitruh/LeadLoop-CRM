import type { Prisma } from "@/generated/prisma/client";
import type { TenantDb } from "@/lib/tenant-db";
import { ApiError } from "@/lib/api-error";
import { workflowSteps, type WorkflowRule } from "@/lib/automation-definition";
export const runStates = ["PENDING", "DONE", "FAILED", "CANCELLED"] as const;
export type RunState = (typeof runStates)[number];
export const HISTORY_PAGE = 40;
export type RunView = {
  id: string;
  leadId: string;
  ruleId: string;
  ruleName: string | null;
  ruleRevision: string | null;
  action: unknown;
  state: string;
  attempts: number;
  runAt: string;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
  rule: { name: string };
  lead: { title: string; contact: { name: string }; deletedAt: string | null };
};
export type WorkflowView = {
  id: string;
  name: string;
  trigger: string;
  condition: unknown;
  action: unknown;
  delayMinutes: number;
  enabled: boolean;
  updatedAt: string;
  createdAt: string;
};
export async function readWorkflowDashboard(
  db: TenantDb,
  businessId: string,
  filters: { state?: RunState; ruleId?: string; cursor?: string } = {},
) {
  return db.$transaction(async (tx) => {
    const conditions: Prisma.AutomationRunWhereInput[] = [
      {
        businessId,
        ...(filters.state ? { state: filters.state } : {}),
        ...(filters.ruleId ? { ruleId: filters.ruleId } : {}),
      },
    ];
    if (filters.cursor) {
      const cursor = await tx.automationRun.findFirst({
        where: { businessId, id: filters.cursor },
        select: { id: true, createdAt: true },
      });
      if (!cursor) throw new ApiError(404, "NOT_FOUND", "History cursor no longer available");
      conditions.push({
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ],
      });
    }
    const rules = await tx.automationRule.findMany({
      where: { businessId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    });
    const rows = await tx.automationRun.findMany({
      where: { AND: conditions },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: HISTORY_PAGE + 1,
      include: {
        rule: { select: { name: true } },
        lead: { select: { title: true, contact: { select: { name: true } }, deletedAt: true } },
      },
    });
    const groups = await tx.automationRun.groupBy({
      by: ["state"],
      where: { businessId },
      _count: { _all: true },
    });
    return {
      rules: rules.map((r) => ({
        id: r.id,
        name: r.name,
        trigger: r.trigger,
        condition: r.condition,
        action: r.action,
        delayMinutes: r.delayMinutes,
        enabled: r.enabled,
        updatedAt: r.updatedAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
      })),
      runs: rows.slice(0, HISTORY_PAGE).map((r) => ({
        id: r.id,
        leadId: r.leadId,
        ruleId: r.ruleId,
        ruleName: r.ruleName,
        action: r.action,
        state: r.state,
        attempts: r.attempts,
        error: r.error,
        rule: r.rule,
        ruleRevision: r.ruleRevision?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        runAt: r.runAt.toISOString(),
        completedAt: r.completedAt?.toISOString() ?? null,
        lead: { ...r.lead, deletedAt: r.lead.deletedAt?.toISOString() ?? null },
      })),
      counts: Object.fromEntries(
        runStates.map((s) => [s, groups.find((g) => g.state === s)?._count._all ?? 0]),
      ) as Record<RunState, number>,
      nextCursor: rows.length > HISTORY_PAGE ? rows[HISTORY_PAGE - 1].id : null,
    };
  });
}
export type WorkflowDashboard = Awaited<ReturnType<typeof readWorkflowDashboard>>;
export async function validateWorkflowReferences(
  tx: Prisma.TransactionClient,
  businessId: string,
  rule: WorkflowRule,
) {
  const steps = workflowSteps(rule.action);
  const ids = [...new Set(steps.flatMap((s) => (s.type === "ASSIGN" ? [s.userId] : [])))];
  const tags = [...new Set(steps.flatMap((s) => (s.type === "ADD_TAG" ? [s.tagId] : [])))];
  if (
    ids.length &&
    (await tx.membership.count({ where: { businessId, userId: { in: ids } } })) !== ids.length
  )
    throw new ApiError(
      400,
      "INVALID_ASSIGNEE",
      "Workflow contains a teammate outside this workspace",
    );
  if (
    tags.length &&
    (await tx.tag.count({ where: { businessId, id: { in: tags } } })) !== tags.length
  )
    throw new ApiError(400, "INVALID_TAG", "Workflow contains a tag outside this workspace");
}
