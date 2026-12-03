import { requireWorkspace, requireOwner } from "@/lib/tenant";
import { getMonitoringSnapshot } from "@/lib/monitoring";
import { durableLimit } from "@/lib/durable-rate-limit";
import { ok, fail, ApiError } from "@/lib/http";
export async function GET(req: Request) {
  try {
    const c = await requireWorkspace();
    requireOwner(c);
    const q = new URL(req.url).searchParams,
      range = q.get("range") ?? "24h";
    if (!["24h", "7d"].includes(range)) throw new ApiError(400, "INVALID_RANGE", "Use 24h or 7d");
    const fresh = q.get("fresh") === "1";
    if (fresh)
      await durableLimit("monitoring-refresh:" + c.businessId + ":" + c.user.id, 12, 60000);
    const response = ok(await getMonitoringSnapshot(c, range === "7d" ? 168 : 24, fresh));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (e) {
    return fail(e);
  }
}
