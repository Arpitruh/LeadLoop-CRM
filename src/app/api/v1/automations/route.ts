import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { requireWorkspace, requireCapability, assertAssignee } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { ruleSchema, processAutomationJobs } from "@/lib/automation";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireCapability(c, "manageAutomation");
    const [rules, runs] = await Promise.all([
      c.db.automationRule.findMany({
        where: { businessId: c.businessId },
        orderBy: { createdAt: "desc" },
      }),
      c.db.automationRun.findMany({
        where: { businessId: c.businessId },
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { rule: { select: { name: true } } },
      }),
    ]);
    return ok({ rules, runs });
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    requireCapability(c, "manageAutomation");
    const a = z
      .discriminatedUnion("kind", [
        z.object({ kind: z.literal("save"), id: z.string().optional(), value: ruleSchema }),
        z.object({ kind: z.literal("run") }),
        z.object({ kind: z.literal("toggle"), id: z.string(), enabled: z.boolean() }),
      ])
      .parse(await jsonBody(req));
    if (a.kind === "run") return ok(await processAutomationJobs(c.businessId));
    if (a.kind === "toggle") {
      const result = await c.db.automationRule.updateMany({
        where: { id: a.id, businessId: c.businessId },
        data: { enabled: a.enabled },
      });
      if (!result.count) throw new ApiError(404, "NOT_FOUND", "Rule not found");
      return ok(result);
    }
    if (a.value.action.type === "ASSIGN") await assertAssignee(c, a.value.action.userId);
    const item = await c.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
      if (a.id) {
        const prev = await tx.automationRule.findFirst({
          where: { id: a.id, businessId: c.businessId },
        });
        if (!prev) throw new ApiError(404, "NOT_FOUND", "Rule not found");
        return tx.automationRule.update({ where: { id: a.id }, data: a.value });
      }
      if ((await tx.automationRule.count({ where: { businessId: c.businessId } })) >= 50)
        throw new ApiError(400, "LIMIT", "Maximum fifty automation rules");
      return tx.automationRule.create({ data: { businessId: c.businessId, ...a.value } });
    });
    return ok(item);
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/automations", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/automations", "POST", handlePOST);
