import { withApiMetrics } from "@/lib/api-metrics";
import { hasCapability } from "@/lib/permissions";
import { requireSameOrigin } from "@/lib/origin";
import { requireWorkspace, assertLeadAccess, assertAssignee } from "@/lib/tenant";
import { jsonBody, ok, fail } from "@/lib/http";
import { taskSchema } from "@/lib/validation";
async function handleGET() {
  try {
    const c = await requireWorkspace();
    const tasks = await c.db.leadTask.findMany({
      where: {
        businessId: c.businessId,
        lead: {
          deletedAt: null,
          ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
        },
        ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
      },
      include: { lead: { include: { contact: { select: { name: true, phoneE164: true } } } } },
      orderBy: { dueAt: "asc" },
      take: 250,
    });
    return ok(tasks);
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const input = taskSchema.parse(await jsonBody(req));
    const lead = await c.db.lead.findFirst({
      where: { id: input.leadId, businessId: c.businessId, deletedAt: null },
    });
    assertLeadAccess(c, lead);
    const assignedToId = !hasCapability(c.role, "assign")
      ? c.user.id
      : input.assignedToId || lead!.assignedToId || c.user.id;
    await assertAssignee(c, assignedToId);
    const task = await c.db.leadTask.create({
      data: {
        businessId: c.businessId,
        leadId: input.leadId,
        assignedToId,
        title: input.title,
        type: input.type,
        dueAt: new Date(input.dueAt),
      },
    });
    return ok(task, 201);
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/tasks", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/tasks", "POST", handlePOST);
