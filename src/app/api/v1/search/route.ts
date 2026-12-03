import { z } from "zod";
import { requireWorkspace } from "@/lib/tenant";
import { requireSameOrigin } from "@/lib/origin";
import { jsonBody, ok, fail } from "@/lib/http";
import { durableLimit } from "@/lib/durable-rate-limit";
import { withApiMetrics } from "@/lib/api-metrics";
import { searchWorkspace } from "@/lib/workspace-search-service";

const inputSchema = z.object({ query: z.string().trim().max(100) });

async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const { query } = inputSchema.parse(await jsonBody(req));
    if (query.length >= 2) await durableLimit(`search:${c.businessId}:${c.user.id}`, 90, 60_000);
    const results = await searchWorkspace(
      c.db,
      {
        businessId: c.businessId,
        userId: c.user.id,
        role: c.role,
      },
      query,
    );
    const response = ok(results);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    const response = fail(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
export const POST = withApiMetrics("/api/v1/search", "POST", handlePOST);
