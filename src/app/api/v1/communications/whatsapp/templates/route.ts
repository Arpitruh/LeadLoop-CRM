import { withApiMetrics } from "@/lib/api-metrics";
import { requireWorkspace } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { durableLimit } from "@/lib/durable-rate-limit";
import { fetchApprovedTemplates } from "@/lib/whatsapp-templates";
import { ok, fail } from "@/lib/http";
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    await durableLimit("wa-catalog:" + c.businessId, 10, 60000);
    return ok(await fetchApprovedTemplates(c.businessId));
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/communications/whatsapp/templates", "GET", handleGET);
