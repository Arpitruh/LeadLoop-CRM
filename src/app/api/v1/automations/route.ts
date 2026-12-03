import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { processAutomationJobs } from "@/lib/automation";
import {
  ruleSchema,
  evaluateConditions,
  workflowSteps,
  stepLabels,
} from "@/lib/automation-definition";
import {
  readWorkflowDashboard,
  runStates,
  validateWorkflowReferences,
} from "@/lib/automation-dashboard";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
import { durableLimit } from "@/lib/durable-rate-limit";
const id = z.string().min(1).max(200);
const revision = z.iso.datetime({ offset: true }).optional();
function privateResponse(r: Response) {
  r.headers.set("Cache-Control", "private, no-store");
  return r;
}
async function handleGET(req: Request) {
  try {
    const c = await requireWorkspace();
    requireCapability(c, "manageAutomation");
    const filters = z
      .object({ state: z.enum(runStates).optional(), ruleId: id.optional(), cursor: id.optional() })
      .parse(Object.fromEntries(new URL(req.url).searchParams));
    return privateResponse(
      ok({
        ...(await readWorkflowDashboard(c.db, c.businessId, filters)),
        workspaceId: c.businessId,
        userId: c.user.id,
      }),
    );
  } catch (e) {
    return privateResponse(fail(e));
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireCapability(c, "manageAutomation");
    const raw = await jsonBody(req);
    const scope = z.object({ workspaceId: id.optional() }).parse(raw);
    if (scope.workspaceId && scope.workspaceId !== c.businessId)
      throw new ApiError(409, "WORKSPACE_CHANGED", "Workspace changed; refresh the page");
    const a = z
      .discriminatedUnion("kind", [
        z.object({
          kind: z.literal("save"),
          id: id.optional(),
          expectedUpdatedAt: revision,
          value: ruleSchema,
        }),
        z.object({ kind: z.literal("run") }),
        z.object({
          kind: z.literal("toggle"),
          id,
          enabled: z.boolean(),
          expectedUpdatedAt: revision,
        }),
        z.object({ kind: z.literal("preview"), leadId: id, value: ruleSchema }),
        z.object({ kind: z.literal("cancelRun"), id }),
        z.object({ kind: z.literal("retryRun"), id }),
      ])
      .parse(raw);
    if (a.kind === "preview") {
      await durableLimit("automation-preview:" + c.businessId + ":" + c.user.id, 40, 60000);
      const result = await c.db.$transaction(async (tx) => {
        await validateWorkflowReferences(tx, c.businessId, a.value);
        const lead = await tx.lead.findFirst({
          where: { businessId: c.businessId, id: a.leadId, deletedAt: null },
          select: {
            id: true,
            businessId: true,
            stage: true,
            source: true,
            valueMinor: true,
            currencyCode: true,
            assignedToId: true,
            title: true,
          },
        });
        if (!lead) throw new ApiError(404, "NOT_FOUND", "Lead not found");
        return {
          leadTitle: lead.title,
          ...evaluateConditions(a.value.condition, lead),
          trigger: a.value.trigger,
          delayMinutes: a.value.delayMinutes,
          steps: workflowSteps(a.value.action).map((step, index) => ({
            number: index + 1,
            label: stepLabels[step.type],
          })),
        };
      });
      return privateResponse(ok(result));
    }
    requireRegularUser(c.user);
    await durableLimit("automation-write:" + c.businessId + ":" + c.user.id, 40, 60000);
    if (a.kind === "run") return ok(await processAutomationJobs(c.businessId, 10));
    if (a.kind === "cancelRun" || a.kind === "retryRun") {
      const updated = await c.db.$transaction(async (tx) => {
        const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT CURRENT_TIMESTAMP AS now`;
        return tx.automationRun.updateMany({
          where: {
            businessId: c.businessId,
            id: a.id,
            state: a.kind === "cancelRun" ? "PENDING" : "FAILED",
            ...(a.kind === "retryRun"
              ? { rule: { enabled: true }, lead: { deletedAt: null } }
              : {}),
          },
          data:
            a.kind === "cancelRun"
              ? { state: "CANCELLED", completedAt: now, error: null }
              : { state: "PENDING", attempts: 0, runAt: now, error: null, completedAt: null },
        });
      });
      if (!updated.count)
        throw new ApiError(
          409,
          "RUN_CHANGED",
          "Run is unavailable or its state changed; refresh history",
        );
      return ok(updated);
    }
    const result = await c.db.$transaction(async (tx) => {
      if (a.kind === "toggle" || a.id) {
        const ruleId = a.id!;
        const previous = await tx.automationRule.findFirst({
          where: { id: ruleId, businessId: c.businessId },
        });
        if (!previous) throw new ApiError(404, "NOT_FOUND", "Rule not found");
        if (a.expectedUpdatedAt && previous.updatedAt.toISOString() !== a.expectedUpdatedAt)
          throw new ApiError(409, "RULE_CHANGED", "Workflow changed; reopen it before saving");
        if (a.kind === "save") await validateWorkflowReferences(tx, c.businessId, a.value);
        if (a.kind === "toggle" && a.enabled)
          await validateWorkflowReferences(tx, c.businessId, ruleSchema.parse(previous));
        const enabled = a.kind === "toggle" ? a.enabled : a.value.enabled;
        const updated = await tx.automationRule.updateMany({
          where: { id: ruleId, businessId: c.businessId, updatedAt: previous.updatedAt },
          data: a.kind === "toggle" ? { enabled } : a.value,
        });
        if (!updated.count)
          throw new ApiError(409, "RULE_CHANGED", "Workflow changed; reopen it before saving");
        // Disable stops new enrollments and cancels jobs that have not committed.
        // Already executing transactions can finish before the cancellation claim.
        if (!enabled) {
          const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT CURRENT_TIMESTAMP AS now`;
          await tx.automationRun.updateMany({
            where: { businessId: c.businessId, ruleId, state: "PENDING" },
            data: { state: "CANCELLED", completedAt: now, error: null },
          });
        }
        return tx.automationRule.findUniqueOrThrow({ where: { id: ruleId } });
      }
      if (a.kind !== "save") throw new ApiError(400, "VALIDATION", "Choose a workflow");
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
      if ((await tx.automationRule.count({ where: { businessId: c.businessId } })) >= 50)
        throw new ApiError(400, "LIMIT", "Maximum fifty automation rules");
      await validateWorkflowReferences(tx, c.businessId, a.value);
      return tx.automationRule.create({ data: { businessId: c.businessId, ...a.value } });
    });
    return ok(result);
  } catch (e) {
    return fail(e);
  }
}
export const GET = withApiMetrics("/api/v1/automations", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/automations", "POST", handlePOST);
