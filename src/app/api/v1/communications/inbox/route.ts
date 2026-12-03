import { z } from "zod";
import { requireWorkspace } from "@/lib/tenant";
import { requireSameOrigin } from "@/lib/origin";
import { fail, ok, jsonBody, ApiError } from "@/lib/http";
import { durableLimit } from "@/lib/durable-rate-limit";
import { withApiMetrics } from "@/lib/api-metrics";
import { communicationChannels, inboxViews } from "@/lib/communication-inbox";
import { inboxPage, markCommunications } from "@/lib/communication-inbox-service";
const id = z.string().min(1).max(300);
const query = z.object({
  q: z.string().trim().max(180).optional(),
  channel: z.enum(communicationChannels).optional(),
  view: z.enum(inboxViews).optional(),
  leadId: id.optional(),
  cursor: id.optional(),
  thread: id.optional(),
});
function privateResponse(response: Response) {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
async function get(req: Request) {
  try {
    const c = await requireWorkspace();
    await durableLimit("communication-inbox:" + c.businessId + ":" + c.user.id, 90, 60000);
    const input = query.parse(Object.fromEntries(new URL(req.url).searchParams));
    return privateResponse(
      ok(
        await inboxPage(c.db, { businessId: c.businessId, userId: c.user.id, role: c.role }, input),
      ),
    );
  } catch (e) {
    return privateResponse(fail(e));
  }
}
async function patch(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const input = z
      .object({ businessId: id, userId: id, ids: z.array(id).min(1).max(80), read: z.boolean() })
      .parse(await jsonBody(req));
    if (input.businessId !== c.businessId || input.userId !== c.user.id)
      throw new ApiError(409, "WORKSPACE_CHANGED", "Workspace changed. Refresh and retry.");
    await durableLimit("communication-read:" + c.businessId + ":" + c.user.id, 60, 60000);
    return privateResponse(
      ok(
        await markCommunications(
          c.db,
          { businessId: c.businessId, userId: c.user.id, role: c.role },
          input.ids,
          input.read,
        ),
      ),
    );
  } catch (e) {
    return privateResponse(fail(e));
  }
}
export const GET = withApiMetrics("/api/v1/communications/inbox", "GET", get);
export const PATCH = withApiMetrics("/api/v1/communications/inbox", "PATCH", patch);
