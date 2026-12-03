import { z } from "zod";
import { requireWorkspace } from "@/lib/tenant";
import { requireSameOrigin } from "@/lib/origin";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
import { durableLimit } from "@/lib/durable-rate-limit";
import { withApiMetrics } from "@/lib/api-metrics";
import { getNotifications, setNotificationRead } from "@/lib/notification-service";
import { NOTIFICATION_LIMIT } from "@/lib/task-notifications";
const input = z.object({
  businessId: z.string().min(1).max(200),
  userId: z.string().min(1).max(200),
  read: z.boolean(),
  entries: z
    .array(z.object({ taskId: z.string().min(1).max(200), eventKey: z.string().min(1).max(100) }))
    .min(1)
    .max(NOTIFICATION_LIMIT),
});
function privateResponse(response: Response) {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
async function handleGET() {
  try {
    const c = await requireWorkspace();
    await durableLimit(`notifications:read:${c.businessId}:${c.user.id}`, 90, 60000);
    return privateResponse(
      ok(
        await getNotifications(c.db, { businessId: c.businessId, userId: c.user.id, role: c.role }),
      ),
    );
  } catch (error) {
    return privateResponse(fail(error));
  }
}
async function handlePATCH(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const data = input.parse(await jsonBody(req));
    if (data.businessId !== c.businessId || data.userId !== c.user.id)
      throw new ApiError(409, "WORKSPACE_CHANGED", "Workspace changed. Refresh and try again.");
    await durableLimit(`notifications:write:${c.businessId}:${c.user.id}`, 60, 60000);
    return privateResponse(
      ok(
        await setNotificationRead(
          c.db,
          { businessId: c.businessId, userId: c.user.id, role: c.role },
          data.entries,
          data.read,
        ),
      ),
    );
  } catch (error) {
    return privateResponse(fail(error));
  }
}
export const GET = withApiMetrics("/api/v1/notifications", "GET", handleGET);
export const PATCH = withApiMetrics("/api/v1/notifications", "PATCH", handlePATCH);
