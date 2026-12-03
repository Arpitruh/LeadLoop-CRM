import { withApiMetrics } from "@/lib/api-metrics";
import { hasCapability } from "@/lib/permissions";
import { requireSameOrigin } from "@/lib/origin";
import {
  requireWorkspace,
  assertLeadAccess,
  assertAssignee,
  requireCapability,
} from "@/lib/tenant";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
import { z } from "zod";
const schema = z.object({
  status: z.enum(["OPEN", "DONE"]).optional(),
  dueAt: z.iso.datetime({ offset: true }).optional(),
  assignedToId: z.string().optional(),
});
type Ctx = { params: Promise<{ id: string }> };
async function handlePATCH(req: Request, { params }: Ctx) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const { id } = await params;
    const input = schema.parse(await jsonBody(req));
    const current = await c.db.leadTask.findFirst({
      where: { id, businessId: c.businessId },
      include: { lead: true },
    });
    if (!current) throw new ApiError(404, "NOT_FOUND", "Task not found");
    assertLeadAccess(c, current.lead);
    if (!hasCapability(c.role, "readAll") && current.assignedToId !== c.user.id)
      throw new ApiError(404, "NOT_FOUND", "Task not found");
    if (input.assignedToId && input.assignedToId !== current.assignedToId) {
      requireCapability(c, "assign");
      await assertAssignee(c, input.assignedToId);
    }
    const task = await c.db.leadTask.update({
      where: { id, businessId: c.businessId },
      data: {
        ...input,
        dueAt: input.dueAt ? new Date(input.dueAt) : undefined,
        completedAt:
          input.status === "DONE" ? new Date() : input.status === "OPEN" ? null : undefined,
      },
    });
    return ok(task);
  } catch (e) {
    return fail(e);
  }
}

export const PATCH = withApiMetrics("/api/v1/tasks/[id]", "PATCH", handlePATCH);
