import { withApiMetrics } from "@/lib/api-metrics";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { ok, fail } from "@/lib/http";
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireCapability(c, "manageTeam");
    return ok(
      await c.db.workspaceAudit.findMany({
        where: { businessId: c.businessId },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    );
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/audit", "GET", handleGET);
