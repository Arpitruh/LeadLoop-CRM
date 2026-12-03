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
import { getFields } from "@/lib/custom-crm-service";
import { readValues, validateValues } from "@/lib/custom-crm";
import { updateLeadSchema } from "@/lib/validation";
type Ctx = { params: Promise<{ id: string }> };
async function handleGET(_req: Request, { params }: Ctx) {
  try {
    const c = await requireWorkspace();
    const { id } = await params;
    const lead = await c.db.lead.findFirst({
      where: { id, businessId: c.businessId, deletedAt: null },
      include: {
        contact: true,
        notes: { orderBy: { createdAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
        tasks: {
          where: !hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {},
          orderBy: { dueAt: "asc" },
        },
      },
    });
    assertLeadAccess(c, lead);
    return ok(lead);
  } catch (e) {
    return fail(e);
  }
}
async function handlePATCH(req: Request, { params }: Ctx) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const { id } = await params;
    const input = updateLeadSchema.parse(await jsonBody(req));
    const current = await c.db.lead.findFirst({
      where: { id, businessId: c.businessId, deletedAt: null },
    });
    assertLeadAccess(c, current);
    if (input.assignedToId !== undefined) {
      requireCapability(c, "assign");
      if (input.assignedToId) await assertAssignee(c, input.assignedToId);
    }
    const saved = await c.db.$transaction(async (tx) => {
      const latest = await tx.lead.findFirst({
        where: { id, businessId: c.businessId, deletedAt: null },
      });
      assertLeadAccess(c, latest);
      const { customValues, ...changes } = input;
      const values =
        customValues === undefined
          ? undefined
          : validateValues(
              await getFields(c.businessId, "LEAD", tx),
              customValues,
              readValues(latest!.customValues),
            );
      const updated = await tx.lead.update({
        where: {
          id,
          businessId: c.businessId,
          ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
        },
        data: { ...changes, ...(values === undefined ? {} : { customValues: values }) },
      });
      await tx.leadEvent.create({
        data: {
          businessId: c.businessId,
          leadId: id,
          actorId: c.user.id,
          action: input.assignedToId !== undefined ? "ASSIGNED" : "UPDATED",
          fromValue: current!.assignedToId,
          toValue: updated.assignedToId,
        },
      });
      return updated;
    });
    return ok(saved);
  } catch (e) {
    return fail(e);
  }
}
async function handleDELETE(req: Request, { params }: Ctx) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireCapability(c, "archive");
    const { id } = await params;
    await c.db.$transaction(async (tx) => {
      const updated = await tx.lead.updateMany({
        where: { id, businessId: c.businessId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      if (!updated.count) throw new ApiError(404, "NOT_FOUND", "Lead not found");
      await tx.leadEvent.create({
        data: { businessId: c.businessId, leadId: id, actorId: c.user.id, action: "DELETED" },
      });
    });
    return ok({ deleted: true });
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/leads/[id]", "GET", handleGET);
export const PATCH = withApiMetrics("/api/v1/leads/[id]", "PATCH", handlePATCH);
export const DELETE = withApiMetrics("/api/v1/leads/[id]", "DELETE", handleDELETE);
